// k5807: код живёт в пакете @local/dsh-orchestrator - тонкий реэкспорт для старых потребителей.
import { main } from '../dsh-orchestrator/lib/services/spawn-guard.mjs';
export * from '../dsh-orchestrator/lib/services/spawn-guard.mjs';
import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
