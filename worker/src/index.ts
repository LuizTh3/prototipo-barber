import {
  addDays,
  createTenantSchema,
  PLANS,
  type BillingEvent,
  type BillingInfo,
  DEFAULT_BOOKING_RULES,
  nowInTz,
  setRoleSchema,
  signUploadSchema,
  slugSchema,
  tenantTimezone,
  type Professional,
  type Service,
  type Tenant,
  type TimeOff,
} from '@barber/shared';
import { booking, newLinkToken } from './booking';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';
import { signCloudinaryParams } from './cloudinary';
import { isEmulator, type Env } from './env';
import { Firestore, FirestoreError } from './firebase/firestore';
import { getUserByEmail, setCustomClaims, verifyIdToken, type AuthUser } from './firebase/identity';

type AppEnv = { Bindings: Env; Variables: { user: AuthUser } };

const app = new Hono<AppEnv>();

app.use('*', (c, next) =>
  cors({
    origin: (origin) => {
      // Em desenvolvimento, qualquer porta de localhost é aceita (o Vite pode mudar de porta).
      if (isEmulator(c.env) && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
      return c.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).includes(origin) ? origin : null;
    },
    allowHeaders: ['Content-Type', 'Authorization', 'X-Bootstrap-Secret'],
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    maxAge: 86400,
  })(c, next),
);

// ---------- Autenticação ----------

const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const header = c.req.header('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw new HTTPException(401, { message: 'Faça login para continuar' });
  try {
    c.set('user', await verifyIdToken(c.env, token));
  } catch {
    throw new HTTPException(401, { message: 'Sessão inválida ou expirada' });
  }
  await next();
};

const requireOwner: MiddlewareHandler<AppEnv> = async (c, next) => {
  const u = c.get('user');
  if (!u.tenantId || u.role !== 'owner') throw new HTTPException(403, { message: 'Apenas o dono da barbearia' });
  await next();
};

const requireMember: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get('user').tenantId) throw new HTTPException(403, { message: 'Conta sem barbearia vinculada' });
  await next();
};

const requireSuperAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get('user').superAdmin) throw new HTTPException(403, { message: 'Apenas administradores da plataforma' });
  await next();
};

const randomId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20);

// ---------- Rotas ----------

/** Situação do secret da service account, sem expor o conteúdo. */
function serviceAccountStatus(raw: string | undefined, projectId: string): string {
  if (!raw?.trim()) return 'ausente ou vazio';
  try {
    const sa = JSON.parse(raw) as { client_email?: string; private_key?: string; project_id?: string };
    if (!sa.client_email || !sa.private_key) return 'JSON sem client_email/private_key';
    if (sa.project_id && sa.project_id !== projectId) return `de outro projeto (${sa.project_id})`;
    return 'ok';
  } catch {
    return 'JSON inválido';
  }
}

/** Diagnóstico rápido do deploy (não expõe segredos, só se estão configurados). */
app.get('/health', (c) =>
  c.json({
    ok: true,
    project: c.env.FIREBASE_PROJECT_ID,
    emulators: c.env.USE_EMULATORS === 'true',
    serviceAccount: serviceAccountStatus(c.env.FIREBASE_SERVICE_ACCOUNT, c.env.FIREBASE_PROJECT_ID),
    allowedOrigins: c.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()),
    // Só diz o que falta; nunca expõe os valores.
    cloudinary: !c.env.CLOUDINARY_CLOUD_NAME
      ? 'falta CLOUDINARY_CLOUD_NAME'
      : !c.env.CLOUDINARY_API_KEY
        ? 'falta CLOUDINARY_API_KEY'
        : !c.env.CLOUDINARY_API_SECRET
          ? 'falta o secret CLOUDINARY_API_SECRET'
          : 'ok',
  }),
);

/**
 * Cria o primeiro super admin (você). Só funciona enquanto o secret BOOTSTRAP_SECRET existir.
 * Depois de usar: `npx wrangler secret delete BOOTSTRAP_SECRET`.
 */
app.post('/bootstrap/super-admin', requireAuth, async (c) => {
  const secret = c.env.BOOTSTRAP_SECRET;
  if (!secret || c.req.header('X-Bootstrap-Secret') !== secret) throw new HTTPException(403, { message: 'Proibido' });
  const u = c.get('user');
  const current = u.email ? await getUserByEmail(c.env, u.email) : null;
  await setCustomClaims(c.env, u.uid, { ...(current?.claims ?? {}), superAdmin: true });
  return c.json({ ok: true, uid: u.uid });
});

/** Super admin cria uma barbearia e vincula o dono (que já precisa ter conta). */
app.post('/admin/tenants', requireAuth, requireSuperAdmin, async (c) => {
  const input = createTenantSchema.parse(await c.req.json());
  const owner = await getUserByEmail(c.env, input.ownerEmail);
  if (!owner) throw new HTTPException(404, { message: 'O dono precisa criar uma conta antes' });
  if (owner.claims.tenantId) throw new HTTPException(409, { message: 'Este usuário já pertence a uma barbearia' });

  const fs = new Firestore(c.env);
  const tenantId = randomId();
  const today = nowInTz(input.timezone).date;
  const paidUntil = input.activeDays > 0 ? addDays(today, input.activeDays) : null;
  const tenant: Omit<Tenant, 'createdAt'> = {
    name: input.name,
    slug: input.slug,
    timezone: input.timezone,
    phone: input.phone,
    plan: input.plan,
    status: 'active',
    paidUntil,
    bookingRules: DEFAULT_BOOKING_RULES,
    ownerUid: owner.uid,
  };
  const billing: BillingInfo = {
    contact: input.contact ?? {},
    priceCents: input.priceCents ?? PLANS[input.plan].priceCents,
  };
  const created: BillingEvent = {
    type: 'create',
    at: new Date().toISOString(),
    by: c.get('user').email ?? 'super admin',
    plan: input.plan,
    days: input.activeDays,
    fromDate: null,
    toDate: paidUntil,
  };

  try {
    // Atômico: se o slug já existir, nada é gravado.
    await fs.commit([
      fs.create(`slugs/${input.slug}`, { tenantId }),
      fs.create(`tenants/${tenantId}`, tenant, ['createdAt']),
      fs.merge(`users/${owner.uid}`, { tenantId, role: 'owner', email: owner.email }, ['updatedAt']),
      fs.create(`billing/${tenantId}`, billing as unknown as Record<string, unknown>, ['updatedAt']),
      fs.create(`billing/${tenantId}/events/${randomId()}`, created as unknown as Record<string, unknown>),
    ]);
  } catch (e) {
    if (e instanceof FirestoreError && (e.grpcStatus === 'FAILED_PRECONDITION' || e.grpcStatus === 'ALREADY_EXISTS')) {
      throw new HTTPException(409, { message: 'Este endereço (slug) já está em uso' });
    }
    throw e;
  }

  await setCustomClaims(c.env, owner.uid, { ...owner.claims, tenantId, role: 'owner' });
  return c.json({ tenantId }, 201);
});

/** Dono da loja dá acesso (owner/barber) a um usuário que já tem conta. */
app.post('/team/role', requireAuth, requireOwner, async (c) => {
  const input = setRoleSchema.parse(await c.req.json());
  const me = c.get('user');
  const target = await getUserByEmail(c.env, input.email);
  if (!target) throw new HTTPException(404, { message: 'Este e-mail ainda não tem conta' });
  if (target.claims.tenantId && target.claims.tenantId !== me.tenantId) {
    throw new HTTPException(409, { message: 'Este usuário pertence a outra barbearia' });
  }
  if (target.uid === me.uid && input.role !== 'owner') {
    throw new HTTPException(400, { message: 'Você não pode remover o próprio acesso de dono' });
  }

  const fs = new Firestore(c.env);
  await fs.commit([
    fs.merge(`users/${target.uid}`, { tenantId: me.tenantId, role: input.role, email: target.email }, ['updatedAt']),
  ]);
  await setCustomClaims(c.env, target.uid, { ...target.claims, tenantId: me.tenantId, role: input.role });
  return c.json({ ok: true });
});

/**
 * Link para o cliente ver/confirmar/remarcar um agendamento, gerado pela equipe
 * (ex.: para a mensagem de confirmação no WhatsApp). Serve também para encaixes.
 * Cada chamada cria um token novo; os anteriores continuam válidos (até 10 por agendamento).
 */
app.post('/team/appointments/:id/link', requireAuth, requireMember, async (c) => {
  const tenantId = c.get('user').tenantId!;
  const id = c.req.param('id');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new HTTPException(404, { message: 'Agendamento não encontrado' });
  const fs = new Firestore(c.env);
  const path = `tenants/${tenantId}/appointments/${id}`;
  const [appt, tenant] = await Promise.all([
    fs.get<{ source: string; linkTokenHashes?: string[] }>(path),
    fs.get<Tenant>(`tenants/${tenantId}`),
  ]);
  if (!appt || !tenant) throw new HTTPException(404, { message: 'Agendamento não encontrado' });
  if (appt.source === 'block') throw new HTTPException(400, { message: 'Bloqueios não têm link' });
  const { token, hash } = await newLinkToken();
  await fs.commit([fs.merge(path, { linkTokenHashes: [...(appt.linkTokenHashes ?? []).slice(-9), hash] })]);
  return c.json({ token, path: `/b/${tenant.slug}/agendamento/${id}?token=${token}` });
});

/** Pasta de cada tipo de imagem dentro da pasta da loja. */
const UPLOAD_FOLDERS = { logo: 'logo', services: 'servicos', professionals: 'barbeiros' } as const;

/**
 * Assinatura para o front enviar imagem direto ao Cloudinary.
 * O Worker fixa a pasta (sempre a da própria loja) e o nome do arquivo:
 *   <raiz>/<tenantId>/logo/logo
 *   <raiz>/<tenantId>/servicos/<serviceId>
 *   <raiz>/<tenantId>/barbeiros/<professionalId>
 * Com overwrite, trocar a foto substitui o arquivo em vez de acumular.
 */
app.post('/uploads/sign', requireAuth, requireOwner, async (c) => {
  const { kind, entityId } = signUploadSchema.parse(await c.req.json());
  const { CLOUDINARY_API_SECRET: secret, CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey } = c.env;
  if (!secret || !cloudName || !apiKey) {
    throw new HTTPException(503, { message: 'Upload de imagens não configurado no servidor' });
  }
  const params = {
    folder: `${c.env.CLOUDINARY_ROOT_FOLDER}/${c.get('user').tenantId}/${UPLOAD_FOLDERS[kind]}`,
    public_id: kind === 'logo' ? 'logo' : entityId!,
    overwrite: 'true',
    invalidate: 'true',
    allowed_formats: 'jpg,jpeg,png,webp,heic',
    timestamp: Math.floor(Date.now() / 1000),
  };
  const signature = await signCloudinaryParams(params, secret);
  return c.json({ cloudName, apiKey, params, signature });
});

// ---------- Página pública (com cache na borda) ----------

const PUBLIC_TTL_SECONDS = 300;

function publicCacheKey(c: Context<AppEnv>, slug: string): Request {
  return new Request(new URL(`/public/${slug}`, c.req.url).toString(), { method: 'GET' });
}

app.get('/public/:slug', async (c) => {
  const slug = slugSchema.safeParse(c.req.param('slug'));
  if (!slug.success) throw new HTTPException(404, { message: 'Barbearia não encontrada' });

  const cache = (caches as unknown as { default: Cache }).default;
  const key = publicCacheKey(c, slug.data);
  const hit = await cache.match(key);
  if (hit) return new Response(hit.body, hit);

  const fs = new Firestore(c.env);
  const ref = await fs.get<{ tenantId: string }>(`slugs/${slug.data}`);
  const tenant = ref && (await fs.get<Tenant>(`tenants/${ref.tenantId}`));
  if (!ref || !tenant || tenant.status !== 'active') throw new HTTPException(404, { message: 'Barbearia não encontrada' });

  const base = `tenants/${ref.tenantId}`;
  const active = { field: 'active', op: 'EQUAL' as const, value: true };
  const [services, pros, timeOffs] = await Promise.all([
    fs.query<Service>(base, 'services', active),
    fs.query<Professional>(base, 'professionals', active),
    fs.query<TimeOff>(base, 'timeOff'),
  ]);
  const today = nowInTz(tenantTimezone(tenant)).date;

  const body = {
    tenantId: ref.tenantId,
    slug: tenant.slug,
    name: tenant.name,
    phone: tenant.phone,
    address: tenant.address,
    logoUrl: tenant.logoUrl,
    theme: tenant.theme ?? 'cobre',
    timezone: tenantTimezone(tenant),
    bookingRules: { ...DEFAULT_BOOKING_RULES, ...tenant.bookingRules },
    services: services.sort((a, b) => a.order - b.order),
    // Só dados públicos do barbeiro (sem comissão nem conta vinculada).
    professionals: pros
      .sort((a, b) => a.order - b.order)
      .map(({ id, name, photoUrl, serviceIds, weekly, active: on }) => ({ id, name, photoUrl, serviceIds, weekly, active: on })),
    timeOffs: timeOffs
      .filter((t) => t.endDate >= today)
      .map(({ professionalId, startDate, endDate }) => ({ professionalId, startDate, endDate })),
  };
  const res = c.json(body, 200, { 'Cache-Control': `public, max-age=${PUBLIC_TTL_SECONDS}` });
  c.executionCtx.waitUntil(cache.put(key, res.clone()));
  return res;
});

/** Chamado pelo painel após editar serviços/perfil, para a página pública atualizar na hora. */
app.post('/public/purge', requireAuth, requireOwner, async (c) => {
  const fs = new Firestore(c.env);
  const tenant = await fs.get<Tenant>(`tenants/${c.get('user').tenantId}`);
  if (tenant) await (caches as unknown as { default: Cache }).default.delete(publicCacheKey(c, tenant.slug));
  return c.json({ ok: true });
});

// Agendamento público: /public/t/:tenantId/...
app.route('/public', booking);

// ---------- Erros ----------

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  if (err instanceof ZodError) {
    return c.json({ error: 'Dados inválidos', issues: err.issues.map((i) => ({ path: i.path, message: i.message })) }, 400);
  }
  console.error(err);
  return c.json({ error: 'Erro interno' }, 500);
});

app.notFound((c) => c.json({ error: 'Rota não encontrada' }, 404));

export default app;
