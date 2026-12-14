import { useState } from 'react'
import { CLASS_COLORS, DEFAULT_CLASS_COLOR } from '@avaliaif/shared'
import type { ClassInput } from '../../services/operations.ts'
import { Button, ColorPicker, Field, Input, Textarea } from '../../components/ui/index.tsx'
import { emptyClass, formOf, isClassFormDirty } from '../../utils/classForm.ts'
import { classGuides } from '../../utils/fieldGuides.ts'

interface ClassFormProps {
  initial?: ClassInput
  submitLabel: string
  busy: boolean
  onSubmit: (input: ClassInput) => void
  /** Avisa se há alterações não salvas. */
  onDirtyChange?: (dirty: boolean) => void
}

const ClassForm = ({ initial, submitLabel, busy, onSubmit, onDirtyChange }: ClassFormProps) => {
  const [form, setForm] = useState<ClassInput>(() => formOf(initial ?? emptyClass()))
  const [touched, setTouched] = useState(false)
  const set = <K extends keyof ClassInput>(key: K, value: ClassInput[K]) => {
    const next = { ...form, [key]: value }
    setForm(next)
    onDirtyChange?.(isClassFormDirty(next, initial))
  }
  const nameError = touched && !form.name.trim() ? 'Informe o nome da turma.' : undefined
  const yearError = touched && (!Number.isInteger(form.year) || form.year < 2000 || form.year > 2100) ? 'Ano entre 2000 e 2100.' : undefined
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        setTouched(true)
        if (form.name.trim() && form.year >= 2000 && form.year <= 2100) onSubmit({ ...form, name: form.name.trim() })
      }}
    >
      <div className="sm:col-span-2">
        <Field label="Nome *" hint={classGuides.name.hint} error={nameError}>{(id, d) => <Input id={id} aria-describedby={d} value={form.name} maxLength={120} placeholder={classGuides.name.placeholder} onChange={(e) => set('name', e.target.value)} required />}</Field>
      </div>
      <Field label="Câmpus" hint={classGuides.campus.hint}>{(id, d) => <Input id={id} aria-describedby={d} value={form.campus} maxLength={120} placeholder={classGuides.campus.placeholder} onChange={(e) => set('campus', e.target.value)} />}</Field>
      <Field label="Curso" hint={classGuides.course.hint}>{(id, d) => <Input id={id} aria-describedby={d} value={form.course} maxLength={120} placeholder={classGuides.course.placeholder} onChange={(e) => set('course', e.target.value)} />}</Field>
      <Field label="Disciplina" hint={classGuides.subject.hint}>{(id, d) => <Input id={id} aria-describedby={d} value={form.subject} maxLength={120} placeholder={classGuides.subject.placeholder} onChange={(e) => set('subject', e.target.value)} />}</Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Ano *" error={yearError}>{(id, d) => <Input id={id} aria-describedby={d} type="number" value={form.year} onChange={(e) => set('year', Number(e.target.value))} />}</Field>
        <Field label="Semestre" hint={classGuides.semester.hint}>{(id, d) => <Input id={id} aria-describedby={d} value={form.semester} maxLength={20} placeholder={classGuides.semester.placeholder} onChange={(e) => set('semester', e.target.value)} />}</Field>
      </div>
      <div className="sm:col-span-2">
        <ColorPicker label="Cor" options={CLASS_COLORS} value={form.color ?? DEFAULT_CLASS_COLOR} onChange={(id) => set('color', id)} />
      </div>
      <div className="sm:col-span-2">
        <Field label="Descrição">{(id) => <Textarea id={id} value={form.description} maxLength={2000} placeholder={classGuides.description.placeholder} onChange={(e) => set('description', e.target.value)} />}</Field>
      </div>
      <div className="sm:col-span-2 flex justify-end"><Button type="submit" busy={busy}>{submitLabel}</Button></div>
    </form>
  )
}

export { ClassForm }
