import React from 'react'

/** Временная заглушка ещё не перенесённых страниц: честное состояние, без выдуманных данных. */
export function StateView({ kind = 'empty', title, text }) {
  return (
    <section className={'state-view state-' + kind} data-state={kind} role="status">
      <h2 className="state-title">{title}</h2>
      {text ? <p className="state-text">{text}</p> : null}
    </section>
  )
}

export function BoardView() {
  return (
    <StateView
      kind="empty"
      title="Доска ещё не перенесена"
      text="S2 переносится отдельной карточкой эпика k5780 - здесь будет 1:1 макет."
    />
  )
}
