# Шаг 0. Установка и активация Agent Skills

Проверено: 28 ноября 2026 года. Проект: `/workspace/mini-ledger`.

## Исходное состояние

В рабочем каталоге не было репозитория приложения, AGENTS.md или установленных
проектных скиллов. Системные skill-installer и skill-creator не обнаружены в
доступных локальных каталогах и через executor skills API.

`/workspace/.agents` и `/workspace/.codex` доступны только для чтения. Поэтому
самостоятельный проект создан в `/workspace/mini-ledger`, а его локальные скиллы —
в `.agents/skills/`, как допускает документация Codex. Для дальнейшей работы
использовать этот проект как рабочий каталог. Глобальные настройки не изменялись.

## Официальные инструменты

Загружены официальные исходники из [openai/skills](https://github.com/openai/skills),
commit `49f948faa9258a0c61caceaf225e179651397431`.

- [skill-installer](https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431/skills/.system/skill-installer)
  использован для проверки каталогов и установки обоих инструментальных скиллов.
- [skill-creator](https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431/skills/.system/skill-creator)
  использован для init_skill.py, генерации agents/openai.yaml и quick_validate.py.

Первая установка через codeload-архив закрепленной версии вернула HTTP 404.
Поддерживаемый установщиком Git fallback успешно установил оба пакета по тому же
commit. Их полные upstream-файлы и LICENSE.txt сохранены в проекте.
Это сбой одного способа загрузки, а не недоступность первоисточника.

Каталог OpenAI `.curated`: проверены 39 скиллов. Каталог Anthropic `skills`:
проверены 19 скиллов. Пять точных запрошенных имен отсутствовали в обоих каталогах.
`frontend-design` присутствует у Anthropic; его описание изучено, но пакет не
устанавливался и не заменяет специализированные роли.

## Созданные продуктовые скиллы

| Имя и путь | Ответственность | Происхождение |
| --- | --- | --- |
| `.agents/skills/apple-design/SKILL.md` | Материалы, иерархия, типографика, темы, SVG | Оригинальная адаптация Apple HIG |
| `.agents/skills/mobile-ux-compact/SKILL.md` | 375×812, большой палец, Quick Add, 44px, доступность | Оригинальная адаптация HIG Layout/Gestures |
| `.agents/skills/ios-motion-physics/SKILL.md` | Шторки, свайпы, Rolling Numbers, reduced motion | Оригинальная адаптация HIG Motion и MDN |
| `.agents/skills/procedural-webaudio-sfx/SKILL.md` | Процедурный звук, unlock, mute, optional haptics | Оригинальная адаптация MDN Web Audio и WebKit |
| `.agents/skills/ios-pwa-github-pages/SKILL.md` | Статика, scope, SW, IDB, расчеты и резерв | Оригинальная адаптация MDN PWA и GitHub Pages |

Каждый SKILL.md содержит YAML name/description и полные рабочие инструкции:
workflow, правила, критерии приемки, первоисточники и ограничения платформы.
Имена совпадают с папками и соответствуют Agent Skills. Во всех пяти папках есть
agents/openai.yaml с корректной ссылкой $skill-name в default_prompt.

Сторонний пакет apple-design не использован. Поэтому вымышленная ссылка на такой
GitHub-репозиторий не добавлялась. Apple fonts, SF Symbols и системные звуки не
скопированы: приложение будет использовать системный шрифт, оригинальные SVG и синтез.

## Проверенные первоисточники

Все обязательные URL доступны: HTTP 200 либо успешное перенаправление на 200.
Недоступных обязательных источников нет. Поэтому офлайн-правило остановки перед
Этапом 1 не применяется.

| Источник | Результат и использование |
| --- | --- |
| https://agentskills.io | Прочитана https://agentskills.io/specification: формат SKILL.md и metadata |
| https://developers.openai.com/codex/skills | Успешный redirect на https://learn.chatgpt.com/docs/build-skills; прочитаны правила локального discovery |
| https://github.com/openai/skills | Доступ через GitHub API/raw/Git; официальные инструменты и curated-каталог |
| https://github.com/anthropics/skills | Доступ через GitHub API/raw; каталог и frontend-design |
| https://developer.apple.com/design/human-interface-guidelines/ | Доступен; разделы Layout, Gestures, Motion, Materials прочитаны через официальный tutorials/data JSON |
| https://developer.apple.com/design/human-interface-guidelines/layout | 200; safe areas, адаптивная компоновка |
| https://developer.apple.com/design/human-interface-guidelines/gestures | 200; привычные жесты и доступные альтернативы |
| https://developer.apple.com/design/human-interface-guidelines/motion | 200; движение и доступность |
| https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_animations | 200 с redirect в CSS/Guides/Animations |
| https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API | 200; AudioContext, узлы и синтез |
| https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps | 200; manifest, offline, storage |
| https://docs.github.com/en/pages | 200; статическое развертывание |

Дополнительно доступны и использованы для уточнений:

- https://developer.apple.com/design/human-interface-guidelines/materials
- https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API
- https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices
- https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay
- https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion
- https://webkit.org/blog/15054/an-html-switch-control/
- https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/

Сырые снимки, HTTP-отчет и bootstrap-скрипты сохранены в исключенной из Git папке
work/. В архиве результата первоисточники не перепечатываются целиком.

## Активация и проверка

AGENTS.md предписывает читать и применять все пять ролей вместе на каждом этапе.
Их полные инструкции прочитаны в текущей сессии. Для Этапа 1 одновременно запущены
пять специализированных проверок; результаты сведены в единый stage-1.md.
Это фактическое применение инструкций, не обещание автоматической смены модели.

Официальный quick_validate.py успешно проверил все пять продуктовых скиллов.
Дополнительно проверены длины name/description, совпадение имен папок, отсутствие
незаполненных TODO, наличие YAML UI metadata и ссылки $skill-name в default_prompt.
Установленные инструментальные файлы сверены с закрепленными upstream-исходниками.

Скиллы локально установлены и доступны для последующих ходов из каталога проекта.
Если клиент не обновит discovery автоматически, следует переоткрыть проект;
в текущем ходе они уже применены путем явного чтения и совместной проверки.

Этап 1 завершает архитектурную часть. По явному протоколу пользователя после него
нужно остановиться и дождаться подтверждения перед созданием приложения на Этапе 2.
