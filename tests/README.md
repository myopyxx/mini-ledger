# Проверки хранилища

Основные сценарии fallback не требуют npm или внешних пакетов:

```sh
node --test tests/storage.test.mjs
```

Для транзакционных сценариев IndexedDB используется `fake-indexeddb` только
в тестовой папке `work/`, исключённой из Git. Без него эти сценарии явно
помечаются как пропущенные; остальные проверки выполняются.

Полный запуск, не меняющий production-зависимости или способ публикации:

```sh
npm --cache ./work/npm-cache install --prefix ./work/testdeps --no-save --package-lock=false --ignore-scripts fake-indexeddb@6.2.8
node --test tests/storage.test.mjs
```

Можно указать другой готовый файл ESM через `MINI_LEDGER_TEST_IDB`:

```sh
MINI_LEDGER_TEST_IDB=/absolute/path/to/fake-indexeddb/build/esm/index.js node --test tests/storage.test.mjs
```

Проверяются миграция сессии, сохранение UUID и порядка записей, повторное открытие
IndexedDB, все object stores, ревизии и конфликты вкладок, атомарные связи оплат,
отказ IndexedDB, квоты localStorage, сохранение старой сессии при неудачной миграции,
ограничение одного писателя без Web Locks, повреждённые данные и режим памяти.
Новые записи никогда не направляются в sessionStorage: это только источник
однократной миграции из предыдущего этапа.

Эмулятор IndexedDB проверяет API и транзакционную семантику в Node; он не заменяет
проверку квот, очистки хранилища и жизненного цикла приложения в Safari на iPhone.
