import { Printer, ArrowLeft } from 'lucide-react';

import { formatAmount } from '../utils/calculations';
import { formatRub } from '../utils/format';
import { mealsWord, mealsCountLabel } from '../utils/text';
// k1644 (ревью, п.5): деньги и подпись-пояснение — общие, без локальных дублей
import { APPROX_HINT, money } from '../utils/itogModel';
/* eslint-disable jsx-a11y-x/control-has-associated-label */
/* eslint-disable no-restricted-syntax -- печатный документ: фиксированные цвета для PDF */


import type { useTripPrintPage } from './useTripPrintPage';
type Vm = ReturnType<typeof useTripPrintPage>;

export default function PrintDocumentView({ vm }: { vm: Vm }) {
  const { menu, shopping, checklist, days, kpi, boughtCount, boughtKeys, actualQty, manualByDay, tripManual, id, anyFact, allFact, anyFactKpi, anyFactDays, hasGrandTotal, realPeopleLabel, printCols, fmtDate, MEAL_LABELS, MEAL_PRINT_STYLE } = vm;
  const trip = vm.trip!;
  // k1644 (ревью, п.5): «≈» ставит общая `money(v, approx)` — тот же формат,
  // что на «Итоге»/«Чеках»; своей approxMoney больше нет.
  return (
    <div style={{ background: '#fff', minHeight: '100vh' }}>
      <div style={{ maxWidth: 820, margin: '0 auto', padding: '0 28px', fontFamily: 'Manrope, system-ui, sans-serif' }}>
        <div data-testid="print-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, borderBottom: '2px solid #10202b', padding: '32px 0 12px', color: '#10202b' }}>
          <div>
            <div style={{ fontFamily: 'Unbounded, sans-serif', fontSize: 24, fontWeight: 700 }}>{trip.name}</div>
            <div style={{ fontSize: 13, color: '#456' }}>{fmtDate(trip.startDate)} — {fmtDate(trip.endDate)} · людей: {realPeopleLabel} · дней: {trip.days?.length ?? 0} · приёмов пищи (с людьми): {kpi.personMeals}</div>
          </div>
          <span style={{ display: 'flex', gap: 8 }}>
            <a href={`/trips/${id}`} style={{ padding: '10px 16px', border: '1px solid #10202b', background: '#fff', color: '#10202b', borderRadius: 8, textDecoration: 'none', fontSize: 14, minWidth: 107, height: 45, display: 'inline-flex', alignItems: 'center', boxSizing: 'border-box' }}>← К походу</a>
            <button type="button" onClick={() => window.print()} style={{ padding: '10px 16px', border: '1px solid #10202b', background: '#fff', borderRadius: 8, font: 'inherit', fontSize: 15, color: '#10202b', height: 45, boxSizing: 'border-box', cursor: 'pointer' }}>Печать</button>
          </span>
        </div>
      </div>

      <div className="print-doc mx-auto" style={{ maxWidth: 820, padding: '32px 28px', color: '#10202b', fontFamily: 'Manrope, system-ui, sans-serif' }}>
        {/* ===== Раздел 1: МЕНЮ ПО ДНЯМ — страница на день ===== */}
        <h2 style={{ fontFamily: "Unbounded, sans-serif", fontSize: 16, fontWeight: 700, margin: "22px 0 8px" }}>Меню по дням</h2>
        {menu.map((day, i) => {
          const tripDay = trip.days?.[i];
          const dayManual = tripDay ? (manualByDay[tripDay.id] ?? []) : [];
          const dayRow = days.find(d => d.dayDate === day.dayDate);
          return (
            <section key={day.dayDate} className="print-page" style={{ paddingTop: 18 }}>
              <div style={{ fontWeight: 700, fontSize: 13, background: '#eef2f6', padding: '6px 8px', margin: 0 }}>
                День {i + 1} · {fmtDate(day.dayDate)}
              </div>
              <p className="print-muted" style={{ margin: '0 0 12px', fontSize: 12 }}>
                <span className="keep-pair"><span className="print-muted">{day.effectivePeople} чел.</span> · <span className="keep-num">{mealsCountLabel(day.meals.length, { short: true })}</span></span>
                {dayRow ? ` · план ${formatRub(dayRow.planned)}${dayRow.actual !== dayRow.planned ? `, факт ${formatRub(dayRow.actual)}` : ''}` : ''}
              </p>
              {/* Fix-6 (п.3): меню СГРУППИРОВАНО по приёмам — «Завтрак», «Обед»,
                  «Ужин», «Перекус» с цветными заголовками (как бейджи в приложении);
                  внутри группы — приёмы в две колонки */}
              {(['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'] as const)
                .filter(mt => day.meals.some(m => m.mealType === mt))
                .map(mt => {
                  const style = MEAL_PRINT_STYLE[mt];
                  return (
                    <div key={mt} style={{ breakInside: 'avoid', marginBottom: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0 6px' }}>
                        <span style={{
                          fontSize: 11, fontWeight: 800, padding: '3px 12px', borderRadius: 999,
                          background: style.bg, border: `1px solid ${style.border}`, color: style.color,
                          textTransform: 'uppercase', letterSpacing: '.06em',
                        }}>
                          {MEAL_LABELS[mt]}
                        </span>
                        <span style={{ flex: 1, height: 1, background: '#dfe5e9' }} />
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px 24px' }}>
                        {day.meals.filter(m => m.mealType === mt).map((meal, mi) => (
                          <div key={mi} style={{ marginBottom: 10 }}>
                            <p style={{ margin: '0 0 3px', fontSize: 14, fontWeight: 700 }}>
                              {meal.recipeName}
                              <span className="keep-pair"><span className="print-muted" style={{ fontWeight: 400, fontSize: 12 }}> · </span> <b className="keep-num">{meal.servings} порц.</b></span>
                            </p>
                            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: '#28384a' }}>
                              {meal.ingredients.map((ing, ii) => (
                                <li key={ii}>
                                  <span className="keep-pair"><span>{ing.name}</span> — <span className="keep-num">{formatAmount(ing.amount, ing.unit)}</span></span>
                                  {(ing as { added?: boolean }).added && <span style={{ color: '#0F7A6E', fontWeight: 700 }}> (+добавлено)</span>}
                                  {(ing as { substitutedFrom?: string }).substitutedFrom && (
                                    <span className="print-muted"> (замена: {(ing as { substitutedFrom?: string }).substitutedFrom})</span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              {dayManual.length > 0 && (
                <div style={{ marginTop: 6, breakInside: 'avoid' }}>
                  <p style={{ margin: '0 0 4px', fontSize: 13, fontWeight: 700, color: '#435663' }}>Дополнительно на день:</p>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5 }}>
                    {dayManual.map(mi => (
                      <li key={mi.id}><span className="keep-pair"><span>{mi.ingredientName}</span> — <span className="keep-num">{formatAmount(mi.amount, mi.unit)}</span></span>{mi.note ? ` (${mi.note})` : ''}</li>
                    ))}
                  </ul>
                </div>
              )}
              {day.meals.length === 0 && dayManual.length === 0 && (
                <p className="print-muted" style={{ fontSize: 12 }}>Нет приёмов пищи.</p>
              )}
            </section>
          );
        })}

        {/* Карточка «на весь поход» — ручные позиции без дня.
            k1662: заголовка «На весь поход» здесь нет — в макете print-web.html три h2
            («Меню по дням», «Закупка…», «Деньги: итоги»), четвёртый гейт видел как
            «ЛИШНЕЕ В ПРИЛОЖЕНИИ». Позиции остаются, уходит только надпись. */}
        {tripManual.length > 0 && (
        <section className="print-page" style={{ paddingTop: 18 }}>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5 }}>
              {tripManual.map(mi => (
                <li key={mi.id}><span className="keep-pair"><span>{mi.ingredientName}</span> — <span className="keep-num">{formatAmount(mi.amount, mi.unit)}</span></span>{mi.note ? ` (${mi.note})` : ''}</li>
              ))}
            </ul>
          </section>
        )}

        {/* ===== Раздел 2: ЗАКУПКА — продукты и деньги ===== */}
        <section className="print-page" style={{ paddingTop: 18 }}>
          <h2 style={{ fontFamily: "Unbounded, sans-serif", fontSize: 16, fontWeight: 700, margin: "22px 0 8px" }}>Закупка: продукты и деньги</h2>
          <p className="print-muted" style={{ fontSize: 12, margin: '0 0 10px' }}>
            Упаковки округлены вверх (излишек остаётся на следующий поход). Отмечено «взято»: {boughtCount}.
          </p>
          {checklist.map(group => (
            <div key={group.category} style={{ breakInside: 'avoid', marginBottom: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 800, margin: '0 0 4px', textTransform: 'uppercase', letterSpacing: '.04em', color: '#435663' }}>
                {group.category}
              </div>
              <table style={{ tableLayout: 'fixed' }}>
                {printCols}
                <thead>
                  <tr>
                    <th>Продукт</th>
                    <th style={{ textAlign: 'right' }}>Нужно</th>
                    {/* Fix-5 (п.12/21): сколько реально взяли — из чеклиста/чека */}
                    <th style={{ textAlign: 'right' }}>Взяли</th>
                    {/* Fix-6 (п.5/21): план — только пока чеки не закрыты.
                        UX-осмотр 31.10 (п.10): единый словарь с экраном ④ — «План/Факт» */}
                    {!allFact && <th style={{ textAlign: 'right' }}>План ₽</th>}
                    {(anyFact || allFact) && <th style={{ textAlign: 'right' }}>Факт ₽</th>}
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map(row => {
                    // k1721: исключённые остаются в таблице своей категории с пометкой,
                    // а не отдельной сноской; ищем строку во ВСЕЙ закупке, не только во включённых.
                    const src = shopping.find(r => r.ingredientId === row.ingredientId);
                    const excluded = Boolean(src?.excluded);
                    // факт-количество: свободный ввод чеклиста («300 г») → расчёт (упаковки/нужно).
                    // Fix-8 (п.6): сохранённый факт переживает изменение потребности.
                    // Fix-7 (п.26): «Взяли» — ВСЕГДА с единицей («0,05 кг», а не «0,05»);
                    // legacy-записи без единицы переводятся в единицы продукта.
                    const act = actualQty[row.ingredientId];
                    const tookStr = act
                      ? (act.unit
                        ? `${act.amount.toLocaleString('ru-RU')} ${act.unit}`
                        : formatAmount(act.amount, row.unit))
                      : (row.packsToBuy != null && row.packSize
                        ? formatAmount(row.packsToBuy * row.packSize, row.unit)
                        : formatAmount(row.needed, row.unit));
                    const isBought = boughtKeys.has(`${row.ingredientId}@${Math.round(row.needed * 1000)}`);
                    return (
                      <tr key={row.ingredientId} style={excluded ? { color: '#7b8a94' } : undefined}>
                        <td>
                          {isBought ? '✓ ' : ''}
                          <span className="keep-pair" style={excluded ? { textDecoration: 'line-through' } : undefined}><span>{row.name}</span></span>
                          {excluded && (
                            <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: '#B14A17' }}>
                              исключено
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}><span className="keep-num">{formatAmount(row.needed, row.unit)}</span></td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}><span className="keep-num">{excluded ? '—' : tookStr}</span></td>
                        {!allFact && (
                          <td style={{ textAlign: 'right' }}>
                            {!excluded && src?.plannedCost != null ? <span className="keep-num">{formatRub(src.plannedCost)}</span> : '—'}
                          </td>
                        )}
                        {(anyFact || allFact) && (
                          <td style={{ textAlign: 'right', fontWeight: src?.hasFact ? 700 : 400 }}>
                            {!excluded && src?.hasFact && src?.actualCost != null
                              ? <span className="keep-num">{formatRub(src.actualCost)}</span>
                              : <span className="print-muted">—</span>}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
        </section>

        {/* ===== Раздел 3: ДЕНЬГИ И ВЫВОДЫ ===== */}
        <section className="print-page" style={{ paddingTop: 18 }}>
          <h2 style={{ fontFamily: "Unbounded, sans-serif", fontSize: 16, fontWeight: 700, margin: "22px 0 8px" }}>Деньги: итоги</h2>
          <table style={{ marginBottom: 14 }}>
            <tbody>
              {/* Fix-6 (п.5): чеки закрыты полностью — план не выводим: «Факт» и всё */}
              {!allFact && (
                <tr>
                  <td>План (на поход)</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}><span className="keep-num">{formatRub(kpi.totalPlanned)}</span></td>
                </tr>
              )}
              {anyFactKpi && (
                <tr>
                  <td>Факт (по введённым чекам)</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}><span className="keep-num">{formatRub(kpi.totalActual)}</span></td>
                </tr>
              )}
              {anyFactKpi && !allFact && (
                <tr>
                  <td>Расхождение</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: kpi.totalActual > kpi.totalPlanned ? '#C24E12' : '#0F7A6E' }}>
                    {kpi.totalPlanned > 0 ? <span className="keep-num">{`${kpi.totalActual > kpi.totalPlanned ? '+' : ''}${Math.round(kpi.totalActual - kpi.totalPlanned).toLocaleString('ru-RU')} ₽`}</span> : '—'}
                  </td>
                </tr>
              )}
              {!anyFactKpi && !allFact && (
                <tr><td>Итого (план)</td><td style={{ textAlign: 'right', fontWeight: 700 }}><span className="keep-num">{money(kpi.totalPlanned, kpi.approx)}</span></td></tr>
              )}
              <tr><td>На одного человека (<span className="keep-num">{realPeopleLabel}</span> чел.)</td><td style={{ textAlign: 'right', fontWeight: 800 }}><span className="keep-num">{money(kpi.perPerson, kpi.approx)}</span></td></tr>
              <tr><td>На один приём пищи (<span className="keep-num">{kpi.personMeals}</span> <span className="keep-num">{mealsWord(kpi.personMeals)}</span> с людьми)</td><td style={{ textAlign: 'right', fontWeight: 700 }}><span className="keep-num">{money(kpi.perPersonMeal, kpi.approx)}</span></td></tr>
            </tbody>
          </table>
          {kpi.approx && (
            <p className="print-muted" style={{ fontSize: 11.5, margin: '0 0 12px' }} data-testid="print-approx-hint">
              {APPROX_HINT}
            </p>
          )}

          <div style={{ fontSize: 13, fontWeight: 800, margin: '0 0 4px', color: '#435663' }}>По дням (если состав группы менялся)</div>
          <table>
            <thead>
              <tr>
                <th>День</th>
                <th style={{ textAlign: 'right' }}>Людей</th>
                {!allFact && <th style={{ textAlign: 'right' }}>План ₽</th>}
                {anyFactDays && <th style={{ textAlign: 'right' }}>Факт ₽</th>}
                <th style={{ textAlign: 'right' }}>На человека в день</th>
              </tr>
            </thead>
            <tbody>
              {days.map(d => (
                <tr key={d.dayDate}>
                  <td><span className="keep-pair"><span>{fmtDate(d.dayDate, { weekday: 'short', day: 'numeric', month: 'short' })}</span></span></td>
                  <td style={{ textAlign: 'right' }}><span className="keep-num">{d.people}</span></td>
                  {!allFact && <td style={{ textAlign: 'right' }}><span className="keep-num">{formatRub(d.planned)}</span></td>}
                  {anyFactDays && <td style={{ textAlign: 'right' }}><span className="keep-num">{formatRub(d.actual)}</span></td>}
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>
                    <span className="keep-num">{d.perPersonDayApprox ? '≈ ' : ''}{formatRub(d.perPersonDay)}</span>
                  </td>
                </tr>
              ))}
              <tr style={{ borderTop: '2px solid #d8dee3' }}>
                <td style={{ fontWeight: 800 }}><span className="keep-pair"><span>Итого</span></span></td>
                <td />
                {!allFact && <td style={{ textAlign: 'right', fontWeight: 800 }}><span className="keep-num">{formatRub(kpi.totalPlanned)}</span></td>}
                {anyFact && <td style={{ textAlign: 'right', fontWeight: 800 }}><span className="keep-num">{formatRub(kpi.totalActual)}</span></td>}
                <td style={{ textAlign: 'right', fontWeight: 800 }}><span className="keep-num">{formatRub(kpi.perPerson)}</span></td>
              </tr>
            </tbody>
          </table>
          {/* k1722: разбивки факта по дням нет не молча — документ подписывает,
              что введена общая сумма и она учтена в итогах целиком. */}
          {hasGrandTotal && (
            <p className="print-muted" style={{ fontSize: 11, marginTop: 6 }} data-testid="print-grand-total-hint">
              Общая сумма чека введена одной цифрой ({formatRub(kpi.totalActual)}) — дневной разбивки факта нет, она учтена в итогах целиком.
            </p>
          )}
          {/* k1721: общая сумма чека не раскладывается по продуктам — «на человека
              в день» оценка, и это видно формулой, а не только «≈». */}
          {days.some(d => d.perPersonDayApprox) && (
            <p className="print-muted" style={{ fontSize: 11, marginTop: 6 }} data-testid="print-per-person-day-hint">
              ≈ «на человека в день» — оценка: общая сумма чека ÷ человеко-дни ({kpi.personDays}).
            </p>
          )}
          <p className="print-muted" style={{ fontSize: 11, marginTop: 10 }}>
            Справедливое деление при разном составе по дням: сложите «на человека в день» только за дни участия.
            Документ подготовлен приложением «Провиант» {new Date().toLocaleDateString('ru-RU')}.
          </p>
        </section>
      </div>
    </div>
  );
}
