import { isEmulator, type Env } from '../env';
import { getAccessToken } from './google-auth';
import { fromFields, toFields, type FsFields, type FsValue } from './values';

/** Erro do Firestore com o status gRPC (ex.: FAILED_PRECONDITION = documento já existe). */
export class FirestoreError extends Error {
  constructor(
    public httpStatus: number,
    public grpcStatus: string,
    message: string,
  ) {
    super(message);
  }
}

export interface Write {
  update?: { name: string; fields: FsFields };
  delete?: string;
  transform?: { document: string; fieldTransforms: FieldTransform[] };
  updateMask?: { fieldPaths: string[] };
  updateTransforms?: FieldTransform[];
  currentDocument?: { exists: boolean } | { updateTime: string };
}

export interface FieldTransform {
  fieldPath: string;
  setToServerValue?: 'REQUEST_TIME';
  increment?: FsValue;
  appendMissingElements?: { values: FsValue[] };
  removeAllFromArray?: { values: FsValue[] };
}

/** Cliente mínimo da API REST do Firestore, com privilégios de admin. */
export class Firestore {
  readonly root: string;
  private readonly base: string;

  constructor(private env: Env) {
    const host = isEmulator(env) ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com';
    this.root = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
    this.base = `${host}/v1`;
  }

  /** Caminho relativo ("tenants/abc") -> nome completo do documento. */
  name(path: string): string {
    return `${this.root}/${path}`;
  }

  private async call<T>(url: string, init: RequestInit = {}): Promise<T> {
    const token = await getAccessToken(this.env);
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
    });
    const body = (await res.json().catch(() => ({}))) as T & { error?: { status?: string; message?: string } };
    if (!res.ok) {
      const err = Array.isArray(body) ? body[0]?.error : body.error;
      throw new FirestoreError(res.status, err?.status ?? 'UNKNOWN', err?.message ?? `Firestore ${res.status}`);
    }
    return body;
  }

  async get<T = Record<string, unknown>>(path: string): Promise<(T & { id: string }) | null> {
    try {
      const doc = await this.call<{ name: string; fields?: FsFields }>(`${this.base}/${this.name(path)}`);
      return { id: doc.name.split('/').pop()!, ...(fromFields(doc.fields ?? {}) as T) };
    } catch (e) {
      if (e instanceof FirestoreError && e.httpStatus === 404) return null;
      throw e;
    }
  }

  /** Lê vários documentos numa única chamada. Ausentes voltam como null, na mesma ordem. */
  async batchGet<T = Record<string, unknown>>(paths: string[]): Promise<((T & { id: string }) | null)[]> {
    if (paths.length === 0) return [];
    const rows = await this.call<{ found?: { name: string; fields?: FsFields }; missing?: string }[]>(
      `${this.base}/${this.root}:batchGet`,
      { method: 'POST', body: JSON.stringify({ documents: paths.map((p) => this.name(p)) }) },
    );
    const byName = new Map<string, (T & { id: string })>();
    for (const r of rows) {
      if (r.found) byName.set(r.found.name, { id: r.found.name.split('/').pop()!, ...(fromFields(r.found.fields ?? {}) as T) });
    }
    return paths.map((p) => byName.get(this.name(p)) ?? null);
  }

  /** Grava várias operações de forma ATÔMICA: ou todas aplicam, ou nenhuma. */
  async commit(writes: Write[]): Promise<void> {
    await this.call(`${this.base}/${this.root}:commit`, { method: 'POST', body: JSON.stringify({ writes }) });
  }

  /** Consulta simples a uma subcoleção. `parentPath` vazio = raiz. */
  async query<T = Record<string, unknown>>(
    parentPath: string,
    collectionId: string,
    where?: { field: string; op: 'EQUAL'; value: unknown },
    limit = 200,
  ): Promise<(T & { id: string })[]> {
    const parent = parentPath ? this.name(parentPath) : this.root;
    const structuredQuery: Record<string, unknown> = { from: [{ collectionId }], limit };
    if (where) {
      structuredQuery.where = {
        fieldFilter: { field: { fieldPath: where.field }, op: where.op, value: toFields({ v: where.value }).v },
      };
    }
    const rows = await this.call<{ document?: { name: string; fields?: FsFields } }[]>(
      `${this.base}/${parent}:runQuery`,
      { method: 'POST', body: JSON.stringify({ structuredQuery }) },
    );
    return rows
      .filter((r) => r.document)
      .map((r) => ({ id: r.document!.name.split('/').pop()!, ...(fromFields(r.document!.fields ?? {}) as T) }));
  }

  // ---- helpers para montar writes ----

  /** Cria o documento; falha (FAILED_PRECONDITION) se já existir. */
  create(path: string, data: Record<string, unknown>, serverTimeFields: string[] = []): Write {
    return {
      update: { name: this.name(path), fields: toFields(data) },
      currentDocument: { exists: false },
      ...(serverTimeFields.length && {
        updateTransforms: serverTimeFields.map((f) => ({ fieldPath: f, setToServerValue: 'REQUEST_TIME' as const })),
      }),
    };
  }

  remove(path: string): Write {
    return { delete: this.name(path) };
  }

  /** Adiciona/remove valores de um array sem ler o documento antes (cria o doc se não existir). */
  arrayOp(path: string, field: string, op: 'add' | 'remove', values: unknown[]): Write {
    const fsValues = values.map((v) => toFields({ v }).v!);
    return {
      transform: {
        document: this.name(path),
        fieldTransforms: [
          op === 'add'
            ? { fieldPath: field, appendMissingElements: { values: fsValues } }
            : { fieldPath: field, removeAllFromArray: { values: fsValues } },
        ],
      },
    };
  }

  /** Cria ou sobrescreve apenas os campos informados (merge). */
  merge(path: string, data: Record<string, unknown>, serverTimeFields: string[] = []): Write {
    return {
      update: { name: this.name(path), fields: toFields(data) },
      updateMask: { fieldPaths: Object.keys(data).filter((k) => data[k] !== undefined) },
      ...(serverTimeFields.length && {
        updateTransforms: serverTimeFields.map((f) => ({ fieldPath: f, setToServerValue: 'REQUEST_TIME' as const })),
      }),
    };
  }
}
