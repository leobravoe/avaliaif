import { describe, expect, it } from 'vitest'
import { previewCertificateViews } from '../../frontend/src/certificates/view.ts'
import {
  CERTIFICATE_CODE_ALPHABET,
  DEFAULT_SETTINGS,
  buildPublication,
  campusLabel,
  certificatePeriod,
  certificateContext,
  certificatePlainText,
  competitionRanks,
  formatCertificateCode,
  generateCertificateCode,
  isCertificateCode,
  normalizeCertificateCode,
  planCertificates,
  publishedCertificates,
  signatureLine,
  signerLogin,
  stampDateTime,
  validateCertificateSettings,
  type ProjectReview,
} from '@avaliaif/shared'

describe('classificação com empates', () => {
  const items = [
    { id: 'a', value: 8.5 },
    { id: 'b', value: 9.001 },
    { id: 'c', value: 8.504 },
    { id: 'd', value: 9 },
    { id: 'e', value: null },
    { id: 'f', value: 7 },
  ]
  it('médias iguais nas duas casas exibidas dividem a posição, e a seguinte pula', () => {
    const ranks = competitionRanks(items, (item) => item.value, (item) => item.id)
    expect(Object.fromEntries(ranks)).toEqual({ b: 1, d: 1, a: 3, c: 3, f: 5 })
    expect(ranks.has('e')).toBe(false)
  })
})

describe('código de verificação', () => {
  it('gera 16 caracteres da base 32 de Crockford, sem I, L, O e U', () => {
    for (let i = 0; i < 200; i += 1) {
      const code = generateCertificateCode()
      expect(isCertificateCode(code)).toBe(true)
      expect(code).not.toMatch(/[ILOU]/)
    }
    expect(CERTIFICATE_CODE_ALPHABET).toHaveLength(32)
    expect(generateCertificateCode(() => new Uint8Array(16).fill(255))).toBe('ZZZZZZZZZZZZZZZZ')
  })

  it('aceita o código digitado com hífens, espaços, minúsculas e as letras confundíveis', () => {
    expect(formatCertificateCode('ABCDEFGHJKMNPQRS')).toBe('ABCD-EFGH-JKMN-PQRS')
    expect(normalizeCertificateCode(' abcd-efgh jkmn-pqrs ')).toBe('ABCDEFGHJKMNPQRS')
    expect(normalizeCertificateCode('O0IL-0000-0000-0000')).toBe('0011000000000000')
    expect(normalizeCertificateCode('ABCD')).toBeNull()
    expect(normalizeCertificateCode('UUUU-UUUU-UUUU-UUUU')).toBeNull()
    expect(normalizeCertificateCode('../../classes/x')).toBeNull()
  })
})

describe('configuração', () => {
  it('a publicação grava a configuração só quando ligada', () => {
    expect(publishedCertificates(DEFAULT_SETTINGS)).toBeNull()
    expect(publishedCertificates({ certificates: { enabled: false, scope: 'overall', topN: 3 } })).toBeNull()
    expect(publishedCertificates({ certificates: { enabled: true, scope: 'category', topN: 2 } })).toEqual({ enabled: true, scope: 'category', topN: 2 })
  })

  it('posição de 1 a 10, só quando ligada', () => {
    expect(validateCertificateSettings(undefined)).toEqual([])
    expect(validateCertificateSettings({ enabled: false, scope: 'overall', topN: 0 })).toEqual([])
    expect(validateCertificateSettings({ enabled: true, scope: 'overall', topN: 11 })).toHaveLength(1)
    expect(validateCertificateSettings({ enabled: true, scope: 'overall', topN: 1.5 })).toHaveLength(1)
  })
})

describe('quem recebe', () => {
  const results = [
    { projectId: 'p1', projectTitle: 'Alfa', teamName: 'Equipe A', category: 'Jogos', audienceEmails: ['b@aluno.ifsc.edu.br', 'a@aluno.ifsc.edu.br'], rank: 1, categoryRank: 1 },
    { projectId: 'p2', projectTitle: 'Beta', teamName: 'Equipe B', category: 'Jogos', audienceEmails: ['c@aluno.ifsc.edu.br'], rank: 2, categoryRank: 2 },
    { projectId: 'p3', projectTitle: 'Gama', teamName: 'Equipe C', category: 'Sistemas', audienceEmails: ['d@aluno.ifsc.edu.br'], rank: 3, categoryRank: 1 },
    { projectId: 'p4', projectTitle: 'Delta', teamName: 'Equipe D', audienceEmails: ['e@aluno.ifsc.edu.br'], rank: null, categoryRank: null },
  ]
  const members = [
    { email: 'a@aluno.ifsc.edu.br', name: 'Ana' },
    { email: 'b@aluno.ifsc.edu.br', name: 'Bruno' },
    { email: 'c@aluno.ifsc.edu.br', name: '' },
    { email: 'd@aluno.ifsc.edu.br', name: 'Davi' },
  ]
  it('autores dos projetos até a posição, com o nome do cadastro; sem nome, fica de fora e é avisado', () => {
    const plan = planCertificates(results, members, { scope: 'overall', topN: 2 })
    expect(plan.recipients.map((item) => [item.projectId, item.holderName, item.rank])).toEqual([['p1', 'Ana', 1], ['p1', 'Bruno', 1]])
    expect(plan.missingNames).toEqual(['c@aluno.ifsc.edu.br'])
  })

  it('na categoria, o primeiro de cada categoria', () => {
    const plan = planCertificates(results, members, { scope: 'category', topN: 1 })
    expect(plan.recipients.map((item) => [item.projectId, item.category])).toEqual([['p1', 'Jogos'], ['p1', 'Jogos'], ['p3', 'Sistemas']])
  })
})

describe('publicação com certificados', () => {
  const review = (projectId: string, average: number): ProjectReview => ({
    projectId, title: projectId, teamName: projectId, category: 'Projetos', memberEmails: [`${projectId}@aluno.ifsc.edu.br`],
    statistics: { average, median: average, min: average, max: average, standardDeviation: 0, validEvaluations: 5 },
    criterionAverages: {}, distribution: [], weightedScores: [], divergentEvaluationIds: [], feedback: [],
  } as unknown as ProjectReview)
  const input = {
    version: 1, visibility: 'private' as const, showRanking: false, minEvaluations: 3,
    composition: { enabled: false, peerWeight: 0.4, publishToStudents: false },
    projects: [review('p1', 8), review('p2', 9), review('p3', 9)], classStatistics: null, classCriterionAverages: {},
    moderation: {}, staffGrades: {},
  }
  it('o resultado de cada equipe leva a posição quando os certificados estão ligados, mesmo sem classificação na turma', () => {
    const off = buildPublication(input, 'agora')
    expect(off.results.map((item) => item.rank)).toEqual([null, null, null])
    const on = buildPublication({ ...input, certificates: { enabled: true, scope: 'overall', topN: 3 } }, 'agora')
    expect(on.results.map((item) => item.rank)).toEqual([3, 1, 1])
  })
})

describe('texto do certificado', () => {
  const base = {
    holderName: 'Maria da Silva', rank: 2, scope: 'overall' as const, category: 'Jogos', projectTitle: 'Horta Inteligente',
    teamName: 'Equipe Verde', cycleTitle: 'Feira de Projetos', className: 'INF 2026.2', subject: 'Programação II', course: 'Técnico em Informática',
    campus: 'Florianópolis', year: 2026, semester: '2',
    startAt: new Date('2026-12-01T13:00:00Z'), endAt: new Date('2026-12-07T20:00:00Z'),
  }
  it('cita aluno, posição, ciclo, projeto, unidade curricular, período e câmpus', () => {
    expect(certificatePlainText(base)).toBe(
      'Certificamos que MARIA DA SILVA obteve o 2º lugar no ciclo de avaliação de projetos “Feira de Projetos”, com o projeto “Horta Inteligente” (Equipe Verde), na unidade curricular Programação II do curso Técnico em Informática, turma INF 2026.2, realizado de 1º de dezembro de 2026 a 7 de dezembro de 2026, no Instituto Federal de Santa Catarina – Câmpus Florianópolis.',
    )
  })

  it('na categoria, cita a categoria; sem repetir turma igual à disciplina nem equipe igual ao projeto', () => {
    const text = certificatePlainText({ ...base, scope: 'category', className: 'Programação II', teamName: 'Horta Inteligente', campus: 'Câmpus São José' })
    expect(text).toContain('2º lugar na categoria Jogos')
    expect(text).not.toContain('turma')
    expect(text).not.toContain('(equipe')
    expect(text).toMatch(/Câmpus São José\.$/)
  })

  it('não repete disciplina, curso nem período escritos no nome da turma', () => {
    const text = certificatePlainText({
      ...base, className: 'Projeto Integrador II - Técnico em Informática Integrado ao Ensino Médio - 2026/2',
      subject: 'Projeto Integrador II', course: 'Técnico em Informática Integrado ao Ensino Médio',
    })
    expect(text).toContain('na unidade curricular Projeto Integrador II do curso Técnico em Informática Integrado ao Ensino Médio (2026/2), realizado')
    expect(text).not.toContain('turma')
    expect(text.match(/2026\/2/g)).toHaveLength(1)
  })

  it('limpa o nome da turma e normaliza curso, disciplina e semestre', () => {
    const context = (className: string, extra: Partial<typeof base> = {}) => certificateContext({ ...base, className, ...extra })
    expect(context('Programação II – 2º ano A (2026/2)')).toEqual({ subject: 'Programação II', course: 'Técnico em Informática', className: '2º ano A', period: '2026/2' })
    expect(context('2º ano A', { semester: '2º semestre' }).period).toBe('2026/2')
    expect(context('2º ano A', { semester: '' }).period).toBe('2026')
    expect(context('2º ano A 2026', { semester: '' }).period).toBe('')
    expect(context('TÉCNICO EM INFORMÁTICA | 2026.2').className).toBe('')
    expect(context('2º ano A', { course: 'Curso Técnico em Informática', subject: 'Disciplina: Programação II' })).toMatchObject({ course: 'Técnico em Informática', subject: 'Programação II' })
    expect(context('Informática 2º ano').className).toBe('Informática 2º ano')
  })

  it('datas no fuso de Brasília, câmpus e assinatura', () => {
    const day = new Date('2026-12-07T23:30:00Z')
    expect(certificatePeriod(day, new Date('2026-12-07T12:00:00Z'))).toBe('em 7 de dezembro de 2026')
    expect(campusLabel('campus Gaspar')).toBe('Câmpus Gaspar')
    expect(campusLabel('')).toBe('')
    expect(signatureLine({ name: 'Ana Souza', role: 'Professora', signedAt: day })).toBe('Assinado eletronicamente por Ana Souza, Professora, em 07/12/2026, às 20h30.')
  })

  it('carimbo: data com segundos e fuso de Brasília, e login do e-mail', () => {
    expect(stampDateTime(new Date('2026-12-08T17:30:12Z'))).toBe('08/12/2026 14:30:12-0300')
    // Perto da meia-noite UTC, a data é a do dia anterior em Brasília.
    expect(stampDateTime(new Date('2026-12-08T02:05:09Z'))).toBe('07/12/2026 23:05:09-0300')
    expect(stampDateTime(new Date('2026-01-01T03:00:00Z'))).toBe('01/01/2026 00:00:00-0300')
    expect(signerLogin('leonardo.bravo@ifsc.edu.br')).toBe('leonardo.bravo')
    expect(signerLogin(' Ana@IFSC.edu.br ')).toBe('Ana')
    expect(signerLogin('')).toBe('')
  })
})

describe('prévia na Visão do aluno', () => {
  const result = (projectId: string, rank: number, emails: string[]) => ({
    projectId, projectTitle: `Projeto ${projectId}`, teamName: `Equipe ${projectId}`, category: 'Sistemas', audienceEmails: emails, rank, categoryRank: rank,
  })
  const input = {
    results: [result('p1', 1, ['a@aluno.ifsc.edu.br']), result('p2', 4, ['b@aluno.ifsc.edu.br'])],
    members: [{ email: 'a@aluno.ifsc.edu.br', name: 'Aluno A' }, { email: 'b@aluno.ifsc.edu.br', name: 'Aluno B' }],
    settings: { enabled: true, scope: 'overall' as const, topN: 3 },
    version: 1,
    cycle: { title: 'Mostra', startAt: new Date(2026, 11, 1), endAt: new Date(2026, 11, 7) },
    turma: { name: 'INF', subject: 'Programação', course: 'Informática', campus: 'Exemplo', year: 2026, semester: '2' },
    signer: { name: 'Servidor', role: 'Cargo informado na emissão' },
  }

  it('mostra só o certificado do aluno escolhido, marcado como prévia e sem código válido', () => {
    const [view, ...rest] = previewCertificateViews({ ...input, email: 'A@aluno.ifsc.edu.br' })
    expect(rest).toEqual([])
    expect(view).toMatchObject({ preview: true, rank: 1, holderName: 'Aluno A', projectTitle: 'Projeto p1' })
    expect(isCertificateCode(view!.code)).toBe(false)
  })

  it('não mostra nada fora das posições certificadas nem com os certificados desligados', () => {
    expect(previewCertificateViews({ ...input, email: 'b@aluno.ifsc.edu.br' })).toEqual([])
    expect(previewCertificateViews({ ...input, email: 'a@aluno.ifsc.edu.br', settings: { ...input.settings, enabled: false } })).toEqual([])
  })
})
