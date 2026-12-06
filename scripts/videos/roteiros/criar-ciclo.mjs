/** Criar um ciclo pelo modal "Novo ciclo" (turma Programação II do seed). A configuração está em configurar-ciclo. */
const preparar = async ({ signIn, go, page }) => {
  await signIn('prof@ifsc.edu.br')
  await go('/servidor')
  await page.getByText('Programação II').first().click()
  await page.waitForURL(/\/servidor\/turmas\/[^/]+/)
  const classPath = page.url().replace(/^https?:\/\/[^/]+/, '').replace(/^(\/servidor\/turmas\/[^/?]+).*$/, '$1')
  await go(`${classPath}/ciclos`)
}

const gravar = async (rec) => {
  const { page } = rec
  await rec.settle(1200)
  rec.caption('1', 'Na turma, a aba Ciclos de avaliação lista os ciclos e a etapa de cada um.')
  await rec.shot()
  rec.hold(0.6)
  await rec.move(page.getByText('Apresentação dos projetos finais').first(), 1)
  rec.hold(1)
  await rec.move(page.getByText('Em avaliação').last(), 0.8)
  rec.hold(1.2)

  rec.caption('2', 'Para começar uma nova rodada de avaliação, clique em Novo ciclo.')
  rec.hold(0.4)
  await rec.click(page.getByRole('button', { name: 'Novo ciclo' }), { wait: 800 })

  const dialog = page.getByRole('dialog')
  rec.caption('3', 'Dê um título que os alunos reconheçam: ele aparece na tela deles.')
  await rec.type(dialog.getByLabel('Título *', { exact: true }), 'Feira de projetos do semestre', { parts: 2 })
  rec.hold(0.8)

  rec.caption('4', 'Modelo de critérios: use um modelo salvo ou os critérios padrão da proposta.')
  await rec.move(dialog.getByLabel('Modelo de critérios', { exact: true }), 0.9)
  rec.hold(0.8)
  await rec.move(dialog.getByText(/Os critérios padrão seguem a proposta/), 0.8)
  rec.hold(1.6)

  rec.caption('5', 'Abertura: a partir de quando os alunos podem avaliar, depois que você abrir o ciclo.')
  await rec.move(dialog.getByLabel('Abertura', { exact: true }), 0.9)
  rec.hold(1.8)

  rec.caption('6', 'Encerramento: o prazo. Depois dele, novas avaliações são recusadas.')
  await rec.move(dialog.getByLabel('Encerramento', { exact: true }), 0.9)
  rec.hold(1.8)

  rec.caption('7', 'Prazos até as 13:00 deixam folga se o limite diário do banco de dados acabar.')
  await rec.move(dialog.getByText(/Prazos até as 13:00/), 0.9)
  rec.hold(2)

  rec.caption('8', 'Em dúvida? O botão ? ao lado do campo explica cada opção.')
  await rec.click(dialog.getByRole('button', { name: 'Ajuda: Prazo de encerramento' }), { wait: 700 })
  rec.hold(2.6)
  await rec.click(page.getByRole('button', { name: 'Fechar ajuda' }), { wait: 500 })

  rec.caption('9', 'Nada aqui é definitivo: tudo pode mudar depois, na aba Configuração.')
  rec.hold(1.6)
  await rec.click(dialog.getByRole('button', { name: 'Criar ciclo' }), { wait: 1800 })

  rec.caption('10', 'O ciclo nasce como Rascunho: os alunos ainda não o veem.')
  rec.hold(0.4)
  await rec.move(page.getByText('Rascunho', { exact: true }).first(), 0.9)
  rec.hold(1.8)

  rec.caption('11', 'Próximo passo: configurar critérios, regras e visibilidade na aba Configuração.')
  await rec.move(page.getByRole('tab', { name: 'Configuração' }).or(page.getByRole('link', { name: 'Configuração' })).first(), 0.9)
  rec.hold(3)
}

export { preparar, gravar }
