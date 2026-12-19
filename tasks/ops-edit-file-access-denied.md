# Задача: ops_edit_file отказывает (ACCESS_DENIED) на файлах tasks/, хотя danger-full-access

Status: TRIAGE (генерируется, не править руками)
Created: 2026-12-15
Карточка: k3992

## Проблема
15.12.2026, оркестратор: `ops_edit_file` на `tasks/worktree-guard-stale-journal.md` и `tasks/env-push-credentials.md`
возвращает `ACCESS_DENIED` ("edit_file: Access is denied. (os error 5)", sandbox mode danger-full-access,
boundary trusted-native-file-operations). При этом:
- ACL файлов не read-only (Authenticated Users: Modify), `IsReadOnly: False`;
- проба на свежем `tmp/ops-probe.txt`: та же OPS-правка прошла (`changed=1`);
- native edit того же файла из SDK проходит.
Значит барьер не в правах ОС и не в общем сэндбоксе, а в OPS-пути записи для каталогов вроде `tasks/`.

## Что сделать
1. Воспроизвести: OPS-правка в `tasks/` -> ACCESS_DENIED; в `tmp/` -> ok.
2. Найти причину в OPS-плагине (разрешённые корни/манифест, а не ACL).
3. Либо починить, либо явно задокументировать, куда OPS писать может, а куда нет - чтобы агенты не обходили правило молча.

## Проверки
- `ops_edit_file` на файле в `tasks/` -> completed
- повторный `node scripts/guard.mjs --strict` чист
