// k5921: preload для `node --test`: node --import ./testlib/temp-tracker.mjs --test
// Каждый тестовый файл node --test получает этот модуль до загрузки теста:
// mkdtemp* уходят в project-local tmp/test-tmp/run-…, а exit/SIGINT/SIGTERM чистят их.
import { installTempTracking } from './temp.mjs';

installTempTracking();
