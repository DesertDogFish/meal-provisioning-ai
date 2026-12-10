import type { useSettingsPage } from '../../useSettingsPage';

type Vm = ReturnType<typeof useSettingsPage>;

/** Секция «Внешний вид» — `m-settings.html:22–28`: тема и шрифт готовки. */
export default function LookSection({ vm }: { vm: Vm }) {
  return (
    <>
      <div className="card-label">Внешний вид</div>
      <div className="card">
        <div className="row row--stack">
          <div className="row-name">Тема</div>
          <div className="seg" id="theme" role="group" aria-label="Тема">
            {vm.THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                data-v={t.id}
                aria-selected={vm.theme === t.id}
                onClick={() => vm.applyThemeChoice(t.id)}
                data-testid={`settings-theme-${t.id}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="row row--stack">
          <div className="row-name">Шрифт при готовке</div>
          <div className="seg" id="font" role="group" aria-label="Шрифт при готовке">
            {vm.FONTS.map((f) => (
              <button
                key={f.id}
                type="button"
                data-v={f.id}
                aria-selected={vm.font === f.id}
                onClick={() => {
                  vm.setCookFont(f.id);
                  vm.setFont(f.id);
                  vm.showSuccess(`Шрифт: ${f.label}`);
                }}
                data-testid={`settings-font-${f.id}`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
