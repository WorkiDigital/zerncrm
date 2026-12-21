/**
 * Banco de mentira para os testes do MCP: imita o pouco do cliente do Supabase que as ferramentas
 * usam (select, eq, order, range, limit, maybeSingle e rpc). `tables` já deve conter só o que a
 * pessoa enxergaria: é assim que os testes simulam as regras de acesso do banco (RLS).
 */
type Row = Record<string, unknown>;

export interface FakeDbData {
  tables: Record<string, Row[]>;
  rpc?: Record<string, (args: Row) => unknown>;
  /** Tabela ou função que deve falhar, para testar o tratamento de erro. */
  failOn?: string;
}

class Query {
  private filters: [string, unknown][] = [];
  private from = 0;
  private to = Number.POSITIVE_INFINITY;
  constructor(
    private readonly data: FakeDbData,
    private readonly table: string,
    private readonly log: string[],
  ) {}
  select(columns?: string) {
    this.log.push(`${this.table}:${columns ?? '*'}`);
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push([column, value]);
    return this;
  }
  order() {
    return this;
  }
  range(from: number, to: number) {
    this.from = from;
    this.to = to;
    return this;
  }
  limit(n: number) {
    this.to = this.from + n - 1;
    return this;
  }
  private rows(): Row[] {
    const all = this.data.tables[this.table] ?? [];
    return all.filter((row) => this.filters.every(([c, v]) => row[c] === v)).slice(this.from, this.to + 1);
  }
  private result() {
    if (this.data.failOn === this.table) return { data: null, error: { message: 'falha simulada' } };
    return { data: this.rows(), error: null };
  }
  async maybeSingle() {
    const r = this.result();
    return r.error ? r : { data: (r.data as Row[])[0] ?? null, error: null };
  }
  then<T>(resolve: (value: { data: Row[] | null; error: { message: string } | null }) => T) {
    return Promise.resolve(this.result()).then(resolve);
  }
}

export function fakeDb(data: FakeDbData) {
  const log: string[] = [];
  return {
    log,
    from: (table: string) => new Query(data, table, log),
    rpc: async (name: string, args: Row) => {
      log.push(`rpc:${name}`);
      if (data.failOn === name) return { data: null, error: { message: 'falha simulada' } };
      const fn = data.rpc?.[name];
      return fn ? { data: fn(args), error: null } : { data: null, error: { message: `sem ${name}` } };
    },
  };
}
