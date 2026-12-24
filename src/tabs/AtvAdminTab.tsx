import type { FormEvent, ReactElement } from 'react'
import { useState } from 'react'
import type { Atv } from '../types/domain'
import { getErrorMessage } from '../lib/labels'

export function AtvAdminTab(props: {
  atvs: Atv[]
  canEdit: boolean
  onAddAtv: (input: { name: string; colorHex?: string; baseMinutes: number; basePriceCop: number }) => Promise<void>
  onUpdateRates: (atvId: string, input: { baseMinutes: number; basePriceCop: number; colorHex?: string }) => Promise<void>
  onToggleActive: (atvId: string, active: boolean) => Promise<void>
  onDeleteAtv: (atvId: string) => Promise<void>
  onError: (message: string) => void
}): ReactElement {
  const { atvs, canEdit, onAddAtv, onUpdateRates, onToggleActive, onDeleteAtv, onError } = props
  const [name, setName] = useState('')
  const [colorHex, setColorHex] = useState('#3b82f6')
  const [baseMinutes, setBaseMinutes] = useState(10)
  const [basePriceCop, setBasePriceCop] = useState(10000)
  const [saving, setSaving] = useState(false)

  const [rateDrafts, setRateDrafts] = useState<Record<string, { baseMinutes: number; basePriceCop: number; colorHex: string }>>(
    {},
  )

  async function handleCreate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (!canEdit) {
      onError('Solo un admin puede crear cuatrimotos.')
      return
    }

    if (basePriceCop < 10000) {
      onError('La tarifa base de una moto no puede ser menor a 10000 COP.')
      return
    }

    setSaving(true)
    try {
      await onAddAtv({
        name,
        colorHex,
        baseMinutes,
        basePriceCop: Math.max(10000, Math.floor(basePriceCop)),
      })
      setName('')
      setColorHex('#3b82f6')
      setBaseMinutes(10)
      setBasePriceCop(10000)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  async function handleRateSave(atvId: string): Promise<void> {
    if (!canEdit) {
      onError('Solo un admin puede editar tarifas.')
      return
    }

    const atv = atvs.find((item) => item.id === atvId)
    if (!atv) {
      return
    }

    const draft = rateDrafts[atvId] ?? {
      baseMinutes: atv.base_minutes,
      basePriceCop: atv.base_price_cop,
      colorHex: atv.color_hex ?? '#3b82f6',
    }

    try {
      await onUpdateRates(atvId, {
        baseMinutes: Math.max(1, Math.floor(draft.baseMinutes)),
        basePriceCop: Math.max(10000, Math.floor(draft.basePriceCop)),
        colorHex: draft.colorHex,
      })
    } catch (error) {
      onError(getErrorMessage(error))
    }
  }

  async function handleToggle(atvId: string, active: boolean): Promise<void> {
    if (!canEdit) {
      onError('Solo un admin puede activar o desactivar cuatrimotos.')
      return
    }

    try {
      await onToggleActive(atvId, active)
    } catch (error) {
      onError(getErrorMessage(error))
    }
  }

  async function handleDelete(atvId: string): Promise<void> {
    if (!canEdit) {
      onError('Solo un admin puede eliminar cuatrimotos.')
      return
    }

    const confirmed = window.confirm(
      'Seguro que deseas eliminar esta cuatrimoto? Su historial financiero se conserva, pero ya no aparecera en operacion.',
    )
    if (!confirmed) {
      return
    }

    try {
      await onDeleteAtv(atvId)
    } catch (error) {
      onError(getErrorMessage(error))
    }
  }

  return (
    <section className="panel">
      <header className="panel-header">
        <h2>Configuracion de cuatrimotos</h2>
        <p className="muted">Crea y configura tarifas base. Rol actual: {canEdit ? 'admin' : 'operator'}.</p>
      </header>

      <form className="inline-form" onSubmit={handleCreate}>
        <label>
          Nombre
          <input required value={name} onChange={(event) => setName(event.target.value)} placeholder="Yamaha 450" />
        </label>

        <label>
          Color
          <input type="color" value={colorHex} onChange={(event) => setColorHex(event.target.value)} />
        </label>

        <label>
          Base minutos
          <input
            required
            type="number"
            min={1}
            value={baseMinutes}
            onChange={(event) => setBaseMinutes(Number(event.target.value))}
          />
        </label>

        <label>
          Base precio (COP)
          <input
            required
            type="number"
            min={10000}
            value={basePriceCop}
            onChange={(event) => setBasePriceCop(Number(event.target.value))}
          />
        </label>

        <button type="submit" disabled={saving || !canEdit}>
          {saving ? 'Guardando...' : 'Agregar'}
        </button>
      </form>

      <div className="table-wrap">
        <table className="responsive-table">
          <thead>
            <tr>
              <th>Moto</th>
              <th>Color</th>
              <th>Base min</th>
              <th>Base COP</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {atvs.map((atv) => {
              const draft = rateDrafts[atv.id]
              const effectiveColor = draft?.colorHex ?? atv.color_hex ?? '#3b82f6'
              return (
                <tr key={atv.id}>
                  <td data-label="Moto">{atv.name}</td>
                  <td data-label="Color">
                    <div className="color-editor">
                      <span className="color-preview-square" style={{ backgroundColor: effectiveColor }} aria-hidden="true" />
                      <input
                        type="color"
                        value={effectiveColor}
                        disabled={!canEdit}
                        aria-label={`Color de ${atv.name}`}
                        onChange={(event) => {
                          const value = event.target.value
                          setRateDrafts((current) => ({
                            ...current,
                            [atv.id]: {
                              baseMinutes: current[atv.id]?.baseMinutes ?? atv.base_minutes,
                              basePriceCop: current[atv.id]?.basePriceCop ?? atv.base_price_cop,
                              colorHex: value,
                            },
                          }))
                        }}
                      />
                    </div>
                  </td>
                  <td data-label="Base min">
                    <input
                      type="number"
                      min={1}
                      value={draft?.baseMinutes ?? atv.base_minutes}
                      disabled={!canEdit}
                      onChange={(event) => {
                        const value = Number(event.target.value)
                        setRateDrafts((current) => ({
                          ...current,
                          [atv.id]: {
                            baseMinutes: value,
                            basePriceCop: current[atv.id]?.basePriceCop ?? atv.base_price_cop,
                            colorHex: current[atv.id]?.colorHex ?? atv.color_hex ?? '#3b82f6',
                          },
                        }))
                      }}
                    />
                  </td>
                  <td data-label="Base COP">
                    <input
                      type="number"
                      min={10000}
                      value={draft?.basePriceCop ?? atv.base_price_cop}
                      disabled={!canEdit}
                      onChange={(event) => {
                        const value = Number(event.target.value)
                        setRateDrafts((current) => ({
                          ...current,
                          [atv.id]: {
                            baseMinutes: current[atv.id]?.baseMinutes ?? atv.base_minutes,
                            basePriceCop: value,
                            colorHex: current[atv.id]?.colorHex ?? atv.color_hex ?? '#3b82f6',
                          },
                        }))
                      }}
                    />
                  </td>
                  <td data-label="Estado">
                    <span className={`badge ${atv.active ? 'ok' : 'inactive'}`}>
                      {atv.active ? 'Activa' : 'Inactiva'}
                    </span>
                  </td>
                  <td data-label="Acciones">
                    <div className="button-row compact">
                      <button type="button" className="secondary" disabled={!canEdit} onClick={() => void handleRateSave(atv.id)}>
                        Guardar
                      </button>
                      <button
                        type="button"
                        className={atv.active ? 'danger' : 'secondary'}
                        disabled={!canEdit}
                        onClick={() => void handleToggle(atv.id, !atv.active)}
                      >
                        {atv.active ? 'Desactivar' : 'Activar'}
                      </button>
                      <button type="button" className="danger" disabled={!canEdit} onClick={() => void handleDelete(atv.id)}>
                        Eliminar
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
