# Играбельная проба у колодца: Адам

Одна самодостаточная HTML-сцена: плоская площадка, готовый колодец (`tools/male-rig-trial/well-source.mjs`, без изменений) и Адам. Ходьба, бег, щелчок по земле и осмотр колодца.

## Сборка и проверка

```bash
node tools/character-showcase/well-prototype/build.mjs   # -> work/character-showcase/well-prototype/index.html
node tools/character-showcase/well-prototype/qa.mjs      # клипы, подошвы, готовый HTML
```

Сборка использует esbuild и three из `tools/character-showcase/node_modules`. Модель берётся из `work/character-showcase/prototype/assets/models/BladesHuman.glb`.

Готовый архив для скачивания: `work/character-showcase/well-prototype/BladesOfWar_Well_Adam.zip`. Прямая ссылка на GitHub: см. ответ в чате.

## Как устроено

- Адам использует клипы `Idle`, `Walk`, `Run` из собственного GLB.
- Для каждого клипа измеряется самая низкая точка подошв (включая обувь) и клип сдвигается по вертикали, чтобы она касалась пола (`ground.mjs`). Сдвиг постоянен внутри клипа, поэтому покачивание таза сохраняется.
- Управление, камера и подход к колодцу сохранены из прежней пробы. Осмотр: персонаж подходит к колодцу на 1,58 м, поворачивается к нему и стоит.

## Ограничения

- Приседа нет: в модели нет клипа приседа.
- Клипы `Attack`, `Hit`, `Death` в сцене не используются.
- Походка и бег проверены численно (ступни на полу, кости двигаются, нет NaN). Визуально в браузере не проверялись.
