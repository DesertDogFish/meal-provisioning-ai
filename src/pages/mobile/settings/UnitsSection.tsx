import type { useSettingsPage } from '../../useSettingsPage';

type Vm = ReturnType<typeof useSettingsPage>;

/** Секция «Единицы» — `m-settings.html:29–35`: единица по умолчанию и цены. */
export default function UnitsSection({ vm }: { vm: Vm }) {
  return (
    <>
      <div className="card-label">Единицы</div>
      <div className="card">
        <div className="row row--stack">
          <div className="row-name">Единица по умолчанию</div>
          <div className="seg" id="unit" role="group" aria-label="Единица по умолчанию">
            {vm.UNITS.map((u) => (
              <button
                key={u.id}
                type="button"
                data-v={u.label}
                aria-selected={vm.unit === u.id}
                onClick={() => {
                  vm.setDefaultUnit(u.id);
                  vm.setUnit(u.id);
                  vm.showSuccess(`Единица по умолчанию: ${u.label}`);
                }}
                data-testid={`settings-unit-${u.id}`}
              >
                {u.label}
              </button>
            ))}
          </div>
        </div>
        <div className="row row--stack">
          <div className="row-name">Цены, пока нет чеков</div>
          <div className="seg" id="prices" role="group" aria-label="Цены, пока нет чеков">
            <button
              type="button"
              data-v="auto"
              aria-selected={vm.prices === 'auto'}
              onClick={() => {
                vm.setPricesMode('auto');
                vm.setPrices('auto');
                vm.showSuccess('Цены: примерно (≈)');
              }}
              data-testid="settings-prices-auto"
            >
              Примерно (≈)
            </button>
            <button
              type="button"
              data-v="none"
              aria-selected={vm.prices === 'none'}
              onClick={() => {
                vm.setPricesMode('none');
                vm.setPrices('none');
                vm.showSuccess('Цены: не показывать');
              }}
              data-testid="settings-prices-none"
            >
              Не показывать
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
