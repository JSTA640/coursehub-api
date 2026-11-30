// Sesión 30 · Carga básica, pequeña y controlada, SOLO contra una API local.
// Uso: npm run load:test            (API en http://localhost:$PORT, por defecto 3000)
//      API_URL=http://127.0.0.1:3001 npm run load:test
// Mide; no certifica capacidad. Los resultados quedan en load-results/ (ignorado por git).
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import autocannon from 'autocannon';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const MAX_CONNECTIONS = 20;
const MAX_DURATION_S = 30;

const baseUrl = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;
const target = new URL(baseUrl);

// Límite de seguridad: nunca contra servicios públicos o de terceros.
if (!LOCAL_HOSTS.has(target.hostname)) {
  console.error(`Rechazado: ${target.hostname} no es local. Esta prueba solo se ejecuta contra localhost.`);
  process.exit(1);
}

// Cada escenario declara su hipótesis ANTES de medir. `check` decide si se cumplió.
const scenarios = [
  {
    name: 'health',
    path: '/health',
    connections: 10,
    duration: 15,
    hypothesis: '10 conexiones durante 15 s en /health (sin límite de tasa, 1 consulta SELECT 1): 0 errores y p99 < 50 ms.',
    check: (r) => r.errors === 0 && r.non2xx === 0 && r.latency.p99 < 50,
  },
  {
    name: 'courses-dentro-del-limite',
    path: '/v1/courses?limit=10',
    connections: 1,
    amount: 15,
    hypothesis: '15 solicitudes secuenciales a GET /v1/courses (bajo el límite de 20/min por ruta): todas 200 y p99 < 100 ms.',
    check: (r) => r.errors === 0 && r.non2xx === 0 && r.latency.p99 < 100,
  },
  {
    name: 'courses-sobre-el-limite',
    path: '/v1/courses?limit=10',
    connections: 5,
    amount: 40,
    hypothesis: '40 solicitudes más con 5 conexiones en el mismo minuto: el ThrottlerGuard responde 429 (no 5xx) y la API sigue respondiendo.',
    check: (r) => r.errors === 0 && (r.statusCodeStats['429']?.count ?? 0) > 0 && r['5xx'] === 0,
  },
];

for (const scenario of scenarios) {
  if (scenario.connections > MAX_CONNECTIONS || (scenario.duration ?? 0) > MAX_DURATION_S) {
    console.error(`Escenario ${scenario.name} supera los límites (${MAX_CONNECTIONS} conexiones, ${MAX_DURATION_S} s).`);
    process.exit(1);
  }
}

const health = await fetch(new URL('/health', baseUrl)).catch(() => null);
if (!health?.ok) {
  console.error(`La API no responde en ${baseUrl}/health. Iníciala antes (npm run start:dev).`);
  process.exit(1);
}

const environment = {
  date: new Date().toISOString(),
  target: baseUrl,
  node: process.version,
  os: `${os.type()} ${os.release()} (${os.arch()})`,
  cpu: `${os.cpus()[0]?.model ?? 'desconocida'} × ${os.cpus().length}`,
  memoryGb: Math.round(os.totalmem() / 1024 ** 3),
};
console.log('Entorno:', environment);

const results = [];
for (const scenario of scenarios) {
  console.log(`\n▶ ${scenario.name}\n  Hipótesis: ${scenario.hypothesis}`);
  const r = await autocannon({
    url: new URL(scenario.path, baseUrl).toString(),
    connections: scenario.connections,
    ...(scenario.amount ? { amount: scenario.amount } : { duration: scenario.duration }),
  });
  const statusCodes = Object.fromEntries(Object.entries(r.statusCodeStats).map(([code, s]) => [code, s.count]));
  const row = {
    escenario: scenario.name,
    ruta: scenario.path,
    conexiones: scenario.connections,
    carga: scenario.amount ? `${scenario.amount} solicitudes` : `${scenario.duration} s`,
    solicitudes: r.requests.total,
    'req/s': Math.round(r.requests.average),
    'p50 ms': r.latency.p50,
    'p99 ms': r.latency.p99,
    'máx ms': r.latency.max,
    errores: r.errors + r.timeouts,
    códigos: JSON.stringify(statusCodes),
    hipótesis: scenario.check(r) ? 'se cumple' : 'NO se cumple',
  };
  results.push({ ...row, hypothesis: scenario.hypothesis });
  console.log(`  Resultado: ${row.hipótesis} · ${JSON.stringify(statusCodes)} · p99 ${row['p99 ms']} ms`);
}

console.log('\nResumen');
console.table(results.map(({ hypothesis, ...row }) => row));

mkdirSync('load-results', { recursive: true });
const file = `load-results/load-${environment.date.replace(/[:.]/g, '-')}.json`;
writeFileSync(file, JSON.stringify({ environment, limits: { MAX_CONNECTIONS, MAX_DURATION_S }, results }, null, 2));
console.log(`\nResultados guardados en ${file}`);
