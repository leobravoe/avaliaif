/**
 * Configurar um ciclo já criado, na aba Configuração (turma Programação II do seed). O ciclo é
 * criado pela tela, fora do vídeo, com os critérios e as regras padrão.
 */
const preparar = async ({ signIn, go, page }) => {
  await signIn('prof@ifsc.edu.br')
  await go('/servidor')
  await page.getByText('Programação II').first().click()
  await page.waitForURL(/\/servidor\/turmas\/[^/]+/)
  const classPath = page.url().replace(/^https?:\/\/[^/]+/, '').replace(/^(\/servidor\/turmas\/[^/?]+).*$/, '$1')
  await go(`${classPath}/ciclos`)
  await page.getByRole('button', { name: 'Novo ciclo' }).click()
  await page.getByLabel('Título *', { exact: true }).fill('Mostra de projetos integradores')
  await page.getByRole('button', { name: 'Criar ciclo' }).click()
  await page.waitForURL(/\/ciclos\/[^/]+/)
  await page.getByLabel('Descrição e orientações', { exact: true }).waitFor()
}

const gravar = async (rec) => {
  const { page } = rec
  const label = (text) => page.getByLabel(text, { exact: true })
  await rec.settle(1000)

  // Dados do ciclo
  rec.caption('1', 'Abra o ciclo em rascunho. A aba Configuração reúne tudo o que ele precisa.')
  await rec.shot()
  rec.hold(0.8)
  await rec.move(page.getByText('Rascunho', { exact: true }).first(), 0.9)
  rec.hold(1.2)

  rec.caption('2', 'Em Descrição e orientações, explique como vai ser a avaliação. Os alunos leem isso antes de avaliar.')
  await rec.type(label('Descrição e orientações'), 'Avalie os projetos durante a mostra, depois de cada apresentação. Use o QR Code do estande para abrir o projeto.', { parts: 3 })
  rec.hold(1)

  rec.caption('3', 'Abertura e prazo de encerramento definem quando os alunos podem avaliar.')
  await rec.move(label('Abertura'), 0.8)
  rec.hold(0.8)
  await rec.move(label('Prazo de encerramento'), 0.8)
  rec.hold(1.4)

  // Critérios
  rec.caption('4', 'Critérios: cada um tem nome, descrição para o aluno, peso e nota máxima.')
  await rec.scrollTo(page.getByRole('heading', { name: /^Critérios/ }), 'start', -16)
  rec.hold(0.6)
  await rec.move(label('Critério 1'), 0.8)
  rec.hold(0.6)
  await rec.move(label('Descrição para o aluno').first(), 0.8)
  rec.hold(1.4)

  rec.caption('5', 'O peso é relativo: o percentual de cada critério aparece logo abaixo.')
  await rec.type(label('Peso').first(), '30', { parts: 1 })
  rec.hold(0.4)
  await rec.move(page.getByText(/% do total/).first(), 0.7)
  rec.hold(1.6)

  rec.caption('6', 'Para incluir outro critério, clique em Adicionar critério (até 10).')
  await rec.click(page.getByRole('button', { name: 'Adicionar critério' }), { wait: 600 })
  rec.caption('7', 'Dê um nome e explique ao aluno o que observar.')
  await rec.type(label('Critério 6'), 'Trabalho em equipe', { parts: 1 })
  await rec.type(label('Descrição para o aluno').nth(5), 'Avalie se todos os integrantes participaram e dominam o projeto.', { parts: 2 })
  rec.hold(0.6)
  rec.caption('8', 'A lixeira remove um critério que não será usado.')
  await rec.move(page.getByRole('button', { name: 'Remover Trabalho em equipe' }), 0.8)
  rec.hold(1.6)

  // Rubrica
  rec.caption('9', 'Rubrica: traduz a nota em classificação. O aluno vê as faixas enquanto avalia.')
  await rec.scrollTo(page.getByRole('heading', { name: 'Rubrica' }), 'start', -16)
  rec.hold(0.6)
  await rec.move(page.getByLabel('Classificação').first(), 0.9)
  rec.hold(1.8)

  // Regras
  rec.caption('10', 'Regras: escala da nota e mínimo de avaliações para mostrar distribuição e comentários.')
  await rec.scrollTo(page.getByRole('heading', { name: 'Regras e visibilidade' }), 'start', -16)
  await rec.move(label('Escala da nota'), 0.8)
  rec.hold(0.8)
  await rec.move(label('Mínimo para divulgar'), 0.8)
  rec.hold(1.4)

  rec.caption('11', 'Marque o que vale neste ciclo: editar avaliações enviadas, autoavaliação, exigir todas.')
  await rec.move(page.getByText('Permitir edição de avaliações enviadas'), 0.8)
  rec.hold(0.7)
  await rec.move(page.getByText('Permitir autoavaliação'), 0.6)
  rec.hold(0.7)
  await rec.move(page.getByText('Exigir todas as avaliações para encerrar'), 0.6)
  rec.hold(1.2)

  rec.caption('12', 'Liberação: todos os projetos na abertura, ou um por vez, conforme as apresentações.')
  await rec.select(label('Liberação das avaliações'), 'manual')
  await rec.move(page.getByText(/Os projetos começam bloqueados/), 0.8)
  rec.hold(2.2)

  rec.caption('13', 'Comentários: permita e, se quiser, exija pontos positivos e sugestões de melhoria.')
  await rec.move(page.getByText('Permitir comentários', { exact: true }), 0.8)
  rec.hold(0.6)
  await rec.click(page.getByText('Exigir sugestões de melhoria', { exact: true }), { wait: 300 })
  rec.hold(1)

  rec.caption('14', 'Visibilidade: o que os alunos verão quando você publicar os resultados.')
  await rec.select(label('Visibilidade dos resultados'), 'shared')
  await rec.move(page.getByText('Mostrar classificação entre projetos'), 0.8)
  rec.hold(2)

  rec.caption('15', 'Nota acadêmica: combine a nota dos alunos com a sua, se precisar.')
  await rec.click(page.getByText('Compor nota acadêmica com a nota do servidor'), { wait: 400 })
  await rec.move(label('Peso dos alunos (%)'), 0.8)
  rec.hold(1.6)

  // Salvar
  rec.caption('16', 'Gostou da configuração? Salve como modelo para reutilizar nos próximos ciclos.')
  await rec.type(page.getByPlaceholder('Nome do modelo'), 'Mostra de projetos', { parts: 1 })
  await rec.click(page.getByRole('button', { name: 'Salvar modelo' }), { wait: 1000 })
  rec.hold(0.6)

  rec.caption('17', 'Clique em Salvar rascunho para guardar as alterações.')
  await rec.click(page.getByRole('button', { name: 'Salvar rascunho' }), { wait: 1200 })
  rec.hold(0.4)

  // O aviso de sucesso fica no topo da aba Configuração.
  rec.caption('18', 'O aviso "Configuração salva." aparece no topo. Altere e salve quantas vezes quiser.')
  const salvo = page.getByText('Configuração salva.')
  await salvo.waitFor({ state: 'visible' })
  await rec.scrollTo(salvo, 'start', -120)
  await rec.move(salvo, 0.9)
  rec.hold(1.8)

  rec.caption('19', 'Depois, cadastre os projetos na aba Projetos e use Validar e abrir ciclo.')
  await rec.move(page.getByRole('tab', { name: 'Projetos' }).or(page.getByRole('link', { name: 'Projetos' })).first(), 0.9)
  rec.hold(3)
}

export { preparar, gravar }
