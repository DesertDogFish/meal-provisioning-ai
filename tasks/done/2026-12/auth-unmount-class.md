# Задача: AuthProvider: обобщить гвард setState после unmount

Status: DONE
Created: 2026-12-15
Восстановлено оркестратором 15.12.2026: файл задачи отсутствовал, карточка k3740 в Done. Содержимое - из карточки.

## Заметки
Задача: tasks/auth-unmount-class.md
Кратко: гвард только в finally; остальные setState после await не защищены, mounted не ставится в true, нет теста unmount. Оценка: C2 · 30 мин
