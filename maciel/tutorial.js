// ------------------------------------------------------------ TUTORIAL INTERATIVO (com PDF)
// Cada tópico tem um resumo e passos. O usuário marca o que já leu/fez (o progresso fica gravado no usuário, em todos os
// aparelhos), busca por assunto, abre a tela do tópico e pede uma visita guiada que destaca cada elemento na própria tela.
// "Baixar tutorial (PDF)" usa a visualização padrão dos relatórios (capa Rótula + Baixar PDF).
const TUT = { feitos: {}, busca: '', topico: 'inicio', carregado: false, tour: null, salvarT: null };

const TUT_MODULOS = [
  { id: 'ini', nome: 'Começando' },
  { id: 'prod', nome: 'Produção' },
  { id: 'm3d', nome: 'Modelo 3D (4D)' },
  { id: 'sup', nome: 'Suprimentos' },
  { id: 'fin', nome: 'Financeiro' },
  { id: 'ges', nome: 'Gestão' },
  { id: 'qua', nome: 'Qualidade' },
  { id: 'rel', nome: 'Relatórios' },
];

// alvo = seletor CSS do elemento a destacar; aba (no passo) = tela onde o alvo está, se for diferente da do tópico.
const TUT_TOPICOS = [
 {id:'gantt_equipes',mod:'prod',aba:'gantt',titulo:'Cronograma: equipe por atividade e histograma',novo:'2026-12-21',quem:'Planejamento e gestão da obra',quando:'Ao definir o efetivo necessário por período',resumo:'Informe as pessoas de cada atividade e evite contar a mesma equipe duas vezes.',passos:[{t:'Abra Equipes por atividade, abaixo do cronograma. Cada linha tem empresa e código do catálogo.',alvo:'[data-gr-equipes]'},{t:'Padrões: pré-montagem 12; içamento de joists e vigas 5, com a mesma equipe; checklist 2. Outras atividades ficam a definir.'},{t:'Em cada atividade, marque Compartilhar equipe e escolha ou nomeie a equipe. Use o mesmo nome quando forem as mesmas pessoas. O histograma conta o maior efetivo do grupo uma vez por dia. Desmarcada, a equipe da atividade é exclusiva e entra separadamente no total.'},{t:'Constante mantém a equipe mobilizada nos dias úteis entre o primeiro início e o último fim planejado das suas atividades.'},{t:'Confira o período e o pico do histograma. A simultaneidade entre atividades da mesma equipe gera aviso para revisar a sequência, sem mudar suas datas.'},{t:'O relatório do cronograma leva pessoas por atividade e histograma. Campos sem equipe ou data são informados como pendências.'}]},
  {id:'planejamento_equipamentos',mod:'prod',aba:'plan',titulo:'Equipamentos por atividade e histograma completo',novo:'2026-12-21',quem:'Planejamento e gestão',quando:'Ao dimensionar os recursos de montagem',resumo:'Selecione equipamentos e compare as necessidades por data junto com as pessoas.',passos:[{t:'Defina a prioridade de cada atividade: Baixa, Normal, Alta ou Urgente. Atividades antigas aparecem como Normal. A prioridade também vai para o CSV e o PDF.',alvo:'[data-pl-i="prioridade"]'},{t:'No 5W2H, em Equipamentos previstos escolha Munck, PTA, Guindaste ou um equipamento cadastrado e clique em Adicionar equipamento.',alvo:'[data-pl-eq-add]'},{t:'Informe a quantidade simultânea por dia. Marque Período próprio para usar datas diferentes, dentro das datas da atividade.'},{t:'Se não houver necessidade, marque Não utiliza equipamentos. Campo não informado é sinalizado como pendente.'},{t:'Em Histograma e no PDF, veja as quantidades por data e o pico por equipamento. O relatório mantém também o fluxo e a justificativa de cada atividade.'},{t:'O histograma representa necessidade planejada. Confira disponibilidade e ajuste recursos compartilhados para não duplicar a alocação.'}]},
  {id:'planejamento_gantt_visual',mod:'prod',aba:'plan',titulo:'PDF visual: cronograma e equipes',novo:'2026-12-21',quem:'Planejamento e gestão',quando:'Ao baixar ou enviar o planejamento',resumo:'Documento em paisagem com metas por atividade, datas e pessoas na mesma linha do tempo.',passos:[{t:'Em Baixar planejamento, escolha Cronograma e equipes (gestão ou cliente).',alvo:'[data-pl-doc]'},{t:'Veja as metas em quantidade e as barras de prazo. O quadro inferior mostra o efetivo total por data; vermelho destaca o pico.'},{t:'A definir indica atividade sem equipe informada. Nesses casos os totais são parciais, sem presumir zero.'},{t:'Todas as atividades ficam em um só quadro, com linhas e colunas compactas (até 45 dias numa folha). Só quando não cabem numa folha o quadro continua na seguinte; o histograma aparece uma vez, no fim, somando todas.'},{t:'O traço colorido à esquerda de cada atividade é a prioridade (cinza = Baixa, azul = Normal, laranja = Alta, vermelho = Urgente). A legenda fica ao lado do título Cronograma de execução, na tela e no PDF.'},{t:'A coluna SOMA, à direita, traz as pessoas-dia de cada atividade e o total do histograma no quadro (equipamentos em unidade-dia).'},{t:'Depois do quadro vem o Somatório do histograma: cada atividade com dias úteis, pessoas por dia e pessoas-dia, a linha TOTAL DO HISTOGRAMA DE PESSOAS e o pico e o total de cada equipamento. Na aba Histograma da tela as tabelas também terminam com o total.'}],novo:'2026-12-31'},
  {id:'remessas_periodo_efetivo', mod:'sup', aba:'estrem', titulo:'Remessas selecionadas: período e situação', novo:'2026-12-21', quem:'Suprimentos e gestão', quando:'Ao conferir recebimentos e entregas pendentes', resumo:'Marque os itens e escolha quais remessas entram no relatório.', passos:[{t:'Marque as TAGs em Remessas e clique em Relatório de remessas dos selecionados.',alvo:'[data-rs-itens]'},{t:'Escolha início, fim e a data usada no filtro. Sem datas, entra todo o histórico.'},{t:'Marque uma ou várias situações: recebidas, pendentes e atrasadas. Pendentes estão no prazo ou sem previsão; atrasadas ainda não chegaram e têm previsão vencida na data de referência.'},{t:'As quantidades nas remessas e os pesos respeitam o filtro; recebido global e pendente global continuam mostrando o total do cadastro.'}]},
  {id:'planejamento_efetivo', mod:'prod', aba:'plan', titulo:'Equipe por atividade e efetivo necessário', novo:'2026-12-21', quem:'Planejamento e gestão', quando:'Ao dimensionar equipes por período', resumo:'Informe pessoas por dia em cada atividade e acompanhe a necessidade simultânea.', passos:[{t:'Ao criar ou editar o planejamento, no passo 5W2H informe Pessoas necessárias por dia em cada atividade.',alvo:'[data-pl-i="pessoas"]'},{t:'Em Histograma, escolha o período e veja por dia ou por semana. O total considera as datas de cada atividade e os dias úteis do plano.',alvo:'[data-pl-vista="efetivo"]'},{t:'A semana mostra o pico diário, não a soma das pessoas dos dias. Pessoas-dia soma as alocações ao longo dos dias.'},{t:'Atividades sem equipe informada aparecem como pendentes. Se uma equipe for compartilhada, ajuste as alocações para não contar as mesmas pessoas duas vezes.'},{t:'O CSV e o PDF do planejamento também mostram a equipe. O cálculo é deste plano; não soma automaticamente outros planos.'}]},
  {id:'custosativ',mod:'fin',aba:'custosativ',quem:'Gestão da obra e Financeiro',quando:'Antes de executar a atividade e durante o acompanhamento dos recursos.',titulo:'Planejamento de custos por atividade',novo:'2026-12-14',resumo:'Planeje a equipe e os equipamentos por período, vincule a atividade do catálogo e compare orçamento, recursos apontados e avanço físico.',passos:[
    {t:'Abra Financeiro › Planejamento de custos por atividade. Filtre a empresa e a data de referência. Rascunhos não entram no total aprovado.',alvo:'#pcaRoot'},
    {t:'Em Novo planejamento, escolha a atividade do catálogo, o período e a meta em quantidade. O percentual representa a parcela do catálogo e não substitui a unidade física. Ao informar a meta, a receita bruta prevista é calculada pelo valor unitário do contrato da executora, com os pesos do item do catálogo.'},
    {t:'Defina funções, pessoas, horas por dia e dedicação. O RH sugere o custo completo médio por função; você pode ajustar a tarifa. Cada recurso pode ter seu próprio período.'},
    {t:'Inclua equipamentos por hora, diária ou mensal. Nos mensais, informe o valor mensal. A diária equivalente aparece automaticamente: mensal ÷ 30. O período usa os dias corridos e o rateio de dedicação. A alocação de um equipamento cadastrado não pode exceder 100% em períodos sobrepostos.'},
    {t:'Salve o rascunho e aprove para fixar o orçamento. Uma revisão fica separada da base aprovada até ser aprovada novamente; o histórico é preservado. A receita também fica fixada na aprovação. Se o preço do catálogo mudar durante um rascunho, revise e salve antes de aprovar.'},
    {t:'Em Apontar recursos, registre o uso diário de equipe/equipamentos ou vincule um uso de Consumo. O avanço vem dos lançamentos e do catálogo, sem duplicar o mesmo avanço registrado na grade e BM.'},
    {t:'Use Relatório (PDF) para escolher os planejamentos visíveis e incluir equipe, equipamentos e apontamentos diários. O relatório respeita os filtros e a referência da tela. Rascunhos ficam identificados e fora dos totais aprovados. Na lista, use PDF ao lado de Abrir para gerar o relatório individual. Na ficha de uma atividade, Relatório (PDF) oferece a mesma opção. A prévia permite baixar PDF ou imprimir.',alvo:'[data-pca=report]',novo:'2026-12-14'},
    {t:'Veja no resumo a receita prevista da meta, os custos de equipe e equipamentos e o resultado previsto. Resultado é receita menos os custos deste planejamento; não é lucro líquido da empresa. Nos orçamentos antigos sem receita gravada, aparece a estimativa pelo catálogo atual até aprovar uma revisão.',alvo:'#pcaEditorQuote',novo:'2026-12-14'},
    {t:'A previsão final é indicativa: custo apontado dividido pelo avanço. Dias sem apontamentos são sinalizados. O planejamento não gera pagamentos nem altera BM, folha ou produção.'},
    {t:'Use Comparar planos para colocar lado a lado de 2 a 6 planejamentos aprovados. Escolha o tempo do período (dia de trabalho, semana ou mês). A tela mostra a leitura para decisão (maior ganho, menor custo por unidade, mais produção por pessoa), os gráficos de custo, produção e ganho por tempo, a tabela completa (serviço, pessoas, custo, produção e ganho, previsto e realizado) e as funções e equipamentos que os planos têm em comum. Verde é o melhor e vermelho o pior de cada linha. O botão Relatório da comparação gera o PDF.',alvo:'[data-pca=compare]',novo:'2026-12-14'}
  ]},
  { id: 'inicio', mod: 'ini', aba: 'tutorial', titulo: 'Primeiro acesso: por onde começar', novo: '2026-12-04',
    resumo: 'Se você nunca usou o sistema, leia este tópico primeiro. Ele mostra o caminho mais curto para cada tipo de trabalho.',
    passos: [
      { t: 'Entre com o login e a senha que o administrador enviou. Na primeira vez, troque a senha em Geral › Configurações.' },
      { t: 'Escolha a obra na Central de obras. A faixa escura no topo sempre mostra em qual obra você está; "← Central de obras" volta para a lista.' },
      { t: 'Use o botão ← Voltar no início do menu para retornar à tela anterior dentro da obra. Se abriu uma subaba, ele retorna à aba de onde você veio. Exemplo: Tarefas › Redmine › Voltar retorna a Tarefas. Para sair para a lista de obras, use Central de obras na faixa escura do topo.', alvo: '[data-obra-voltar]', novo: '2026-12-04' },
      { t: '"Meu dashboard" (no menu e ao lado do seu nome) mostra a obra por área: Suprimentos, Consumo, Financeiro, Gestão, Qualidade e SESMT. Só aparecem as áreas liberadas para você.', alvo: '#menuDashboardGeral', novo: '2026-12-16' },
      { t: 'O primeiro cartão do Meu dashboard é Produção: mostra o % físico da obra, que é a média do avanço de cada empresa nos Lançamentos. Logo abaixo aparecem o % de cada empresa, quanto a obra andou no mês e quantas atividades já foram concluídas. Clique no número para abrir Lançamentos.', alvo: '#menuDashboardGeral', novo: '2026-12-18' },
      { t: 'Se uma empresa passou parte do contrato para outra (Medição › Transferir saldo), o % dela é contado sobre o contrato de antes: o que ela fez dividido pelo contrato atual mais o valor que ela passou. Assim o % não sobe só porque o contrato dela ficou menor.', alvo: '#menuDashboardGeral', novo: '2026-12-18' },
      { t: 'Todos os gráficos dos cartões são de colunas em pé. Em percentual (empresas e tipos de material) a coluna cheia vale 100% e o número fica em cima dela. Nas não conformidades, cada situação tem uma coluna com a sua cor e a quantidade em cima. Passe o mouse sobre a coluna para ver o detalhe.', alvo: '#menuDashboardGeral', novo: '2026-12-18' },
      { t: 'No topo ficam os Pontos de atenção: só o que pede ação agora (remessa atrasada, conta vencida, NC com resposta atrasada, checklist atrasado, ação de segurança vencida…). Vermelho é o mais urgente. Clique no ponto para abrir a aba certa.', novo: '2026-12-16' },
      { t: 'Cada cartão tem o número principal da área e as linhas que importam. Clique em qualquer número para ir direto à aba (por exemplo, "Respondidas aguardando aprovação" abre Não conformidades já filtradas).', novo: '2026-12-16' },
      { t: 'Use "Competência" para ver os valores de outro mês (custos, medição e registros do mês). Prazos e pendências são sempre de hoje. No fim, "Recebimento e consumo por tipo de material" mostra o detalhe de material.', novo: '2026-12-16' },
      { t: 'Encarregado / campo: use Lançamentos (produção do dia), Apontar montagem (peças montadas), Relatório diário (RDO) e Modelo 3D.' },
      { t: 'Planejamento: use Painel, Cronograma (Gantt), Planejamento 5W2H e Dashboard cliente.' },
      { t: 'Suprimentos: use Materiais, Remessas, Consumo físico e Inventário.' },
      { t: 'Financeiro: use Medição (BM), Equipamentos, Projeção e Contas a pagar.' },
      { t: 'Empresa terceirizada: você vê só os dados da sua empresa. Responda as não conformidades em Qualidade dentro do prazo.' },
      { t: 'Ficou em dúvida numa tela? Abra este Tutorial, procure o assunto na busca e clique em "Guiar passo a passo": o sistema mostra cada botão na própria tela.' },
    ],
    dica: 'Não precisa ler tudo de uma vez. Leia só os tópicos do seu trabalho; o resto fica para quando precisar.' },

  { id: 'glossario', mod: 'ini', aba: 'tutorial', titulo: 'Palavras usadas no sistema (glossário)', novo: '2026-11-17',
    resumo: 'O significado, em linguagem simples, das palavras que aparecem nas telas.',
    termos: [
      ['Fiscalização (no cronograma)', 'Atividade de uma empresa medida pelo avanço da obra, como a Estrutura Montagens. Ela não tem quantidade própria: entra só no valor do físico-financeiro, nunca nas quantidades do Gantt e do planejamento.'],
      ['Índice de cumprimento', 'Quanto do que o cronograma previa até hoje já foi feito. 100% = em dia; abaixo de 90% = atrasado. Pode ser físico (produção) ou financeiro (valor medido).'],
      ['Envios', 'Registro de todos os e-mails que o sistema mandou e das tarefas ou respostas criadas no Redmine, com a mensagem, os destinatários e as cópias de cada um (Gestão › Envios).'],
      ['Auditoria do IFC', 'Comparação entre as peças de estrutura metálica dos modelos IFC (Modelo 3D) e o cadastro de Materiais. Mostra as marcas que faltam cadastrar, com a quantidade encontrada no modelo; concreto e peças não metálicas ficam de fora.'],
      ['Efetivo necessário', 'Soma das pessoas alocadas nas atividades que acontecem no mesmo dia, dentro do plano selecionado. Equipes compartilhadas precisam ter as alocações ajustadas.'],
      ['Somatório do histograma', 'Total do período do plano: pessoas-dia de cada atividade somadas (igual à soma das barras diárias) e o total de cada equipamento em unidade-dia. Fica no fim do quadro de cronograma e equipes.'],
      ['Pessoas-dia', 'Soma das pessoas planejadas em cada dia útil: uma equipe de 5 pessoas por 3 dias representa 15 pessoas-dia. Não é a quantidade de pessoas únicas.'],
      ['Recorte de remessas', 'Período e situações escolhidos para mostrar somente as remessas que atendem aos filtros, sem alterar o recebido total do cadastro.'],
      ['Cópia em Enviados', 'Cópia de cada e-mail enviado pelo sistema gravada na pasta Enviados do webmail da caixa da gestão. Liga-se no Painel administrativo › Configurações, com a senha da caixa.'],
      ['Caixa da gestão', 'E-mail da gestão (gestao@mtecengenharia.net). Por padrão recebe só o resumo semanal (e, se ligado, o resumo diário de prazos vencidos). A cópia de cada e-mail e o aviso de cada evento podem ser ligados em Painel administrativo › Configurações.'],
      ['Resumo semanal', 'E-mail executivo que chega toda segunda-feira na caixa da gestão: para cada obra, o que foi feito na semana anterior, o que foi fechado, o que está em aberto e quem usou o sistema, mais as tarefas.'],
      ['Fiscalização pelo avanço da obra', 'Forma de medir a ESTRUTURA MONTAGENS. Ela não lança produção. Cada atividade dela vale o avanço da obra nas atividades de montagem ligadas: o que as montadoras já fizeram dividido pelo total delas. % do item = soma de peso × avanço. Valor medido = % do item × valor do item.'],
      ['Evidências da frente', 'Fotos vinculadas à frente inspecionada. O relatório reúne as imagens no tópico correspondente, inclusive antes e depois das correções, sem misturar empresas ou tratar foto sem avaliação como aprovação.'],
      ['Checklist mensal de equipamento', 'Inspeção de segurança feita uma vez por mês em cada equipamento da obra (SESMT › Ocorrências › Equipamentos). Cada item é OK, não conforme ou não se aplica, com observação e foto. Com algum item não conforme, o equipamento fica NÃO APTO.'],
      ['Relatório de desvio de segurança', 'Documento de um desvio (SESMT › Desvios e incidentes › Relatório): ficha, registro da ocorrência, medidas adotadas, acompanhamento, assinaturas e anexo fotográfico.'],
      ['Envio confirmado pelo Redmine', 'No RDO › Envio: "Tarefa #N" em verde quando o Redmine criou a tarefa do RDO da gestão (clique para abrir). Se o envio foi recusado aparece "Falha no envio" em vermelho, com o erro.'],
      ['Medidas adotadas', 'O que foi feito depois do desvio, com data: paralisação, reorientação, advertência, DDS… Cada medida é um passo no relatório do desvio.'],
      ['Pontos de atenção', 'No Meu dashboard, a lista do que pede ação agora em cada área (prazo vencido, conta sem baixa, resposta para aprovar). Clicar leva à aba certa.'],
      ['% físico da obra', 'No Meu dashboard, a média do avanço das empresas. O avanço de cada empresa é o que ela lançou em cada atividade do catálogo, pesado pelo valor da atividade no contrato dela (a mesma linha "TOTAL DO CONTRATO" de Lançamentos). Empresa que transferiu saldo para outra é medida sobre o contrato de antes da transferência.'],
      ['Competência', 'Mês usado nos valores e registros do Meu dashboard (custos, medição, registros do mês). Prazos e pendências são sempre os de hoje.'],
      ['Cadastro inicial pela inspeção', 'Nome e empresa salvos para reutilizar o colaborador nos próximos lançamentos, enquanto a ficha aguarda a complementação de dados e documentos.'],
      ['Responsável da ocorrência', 'Empresa e colaborador vinculados a cada desvio ou não conformidade da inspeção, independentemente da empresa do cabeçalho.'],
      ['Planejamento de custos por atividade', 'Orçamento da equipe e dos equipamentos de uma atividade do catálogo, por período e dedicação. Compara recursos apontados e avanço lançado, sem gerar pagamentos.'],
      ['Receita prevista da meta', 'Quantidade que será executada × valor unitário do contrato da executora, distribuído pelos pesos do item do catálogo. É uma previsão bruta.'],
      ['Resultado previsto da atividade', 'Receita prevista da meta menos os custos orçados de equipe e equipamentos. Outros gastos fora do planejamento não entram nessa diferença.'],
      ['Diária equivalente do mensal', 'Valor mensal dividido por 30. O total do período usa os dias corridos e o rateio de dedicação, sem arredondar a diária antes do cálculo.'],
      ['Comparação de planejamentos', 'Planejamentos de custos aprovados lado a lado: custo, produção e ganho por dia, semana ou mês, custo por unidade, produção por pessoa-dia e recursos em comum. Ajuda a escolher o arranjo de equipe e equipamentos mais vantajoso.'],
      ['PDF de custos por atividade', 'Relatório com equipe, equipamentos, custo previsto total, previsto até a referência e custo realizado pelos apontamentos. Sem apontamento não significa custo zero.'],
      ['Marcos por local', 'Datas de referência de uma frente. Não dividem quantidades consolidadas nem representam produção executada.'],
      ['PDF do cronograma', 'Documento separado de Estrutura (cabeçalho CMM, base EJ + CMM) ou Cobertura (Globo Aços), em paisagem, com quantidades físicas, datas, avanço e linha do tempo na data de referência escolhida.'],
      ['Avanço da rua (checklist)', 'Percentual executado de uma rua: fixação 30% + torque 30% + pintura 40%, cada item contado pelos quatro limites da rua com o item OK. O geral é a média das ruas em aberto.'],
      ['Item de checklist atrasado', 'Item (fixação, torque ou pintura) cujo término previsto já passou sem estar OK. Abre automaticamente uma não conformidade para a CMM; a rua mostra as NCs dos seus limites.'],
      ['Empresa inativa', 'Empresa que não aparece mais nas listas de escolha para itens novos (na obra G200: EJ). Tudo o que ela já executou, lançou e registrou continua no catálogo, nos lançamentos, na medição e nos relatórios.'],
      ['Mapas do checklist', 'Três controles independentes de qualidade da CMM: eixos verticais, trechos horizontais A/F e ruas. Cada local mantém seus três itens, executor, datas, histórico e Gantt.'],
      ['Itens para solicitar (canteiro)', 'Cadastro de itens avulsos reutilizáveis, salvo no servidor por obra. Nome, unidade e local podem ser usados em pedidos futuros. Excluir uma solicitação não apaga o item.'],
      ['Unidade da solicitação', 'Tipo da quantidade solicitada, como litros (L), quilogramas (kg), unidades (UND/un), pacotes (PCT/pct) ou caixas. Unidades diferentes não são somadas nem convertidas automaticamente.'],
      ['Plano de ação para o cliente', 'Versão do planejamento com as atividades programadas, ações, premissas executivas e impactos condicionais no sequenciamento. Use a prévia para conferir e baixar o PDF destinado ao cliente.'],
      ['Premissa executiva', 'Sequência técnica considerada para realizar uma atividade, como alinhar as terças de um trecho antes de instalar as telhas. A premissa descreve como o trabalho será coordenado.'],
      ['Capacidade de produção por material', 'Quantidade que os materiais recebidos e as composições cadastradas permitem executar, limitada às peças do IFC por local; a pré-montagem de joists sem conjunto próprio no IFC usa a quantidade do catálogo/produção. Não é uma taxa de produtividade. Sem vínculo confirmado, a quantidade não é liberada.'],
      ['Período do relatório no Redmine', 'Em Pessoal e Equipamentos, as datas e os filtros são escolhidos antes do destino do envio. A tarefa recebe um PDF novo do período confirmado, mesmo quando já existe um destino salvo.'],
      ['Detalhamento de equipamentos no BM', 'Lista dos custos por máquina em Descontos e valor a faturar: uso ou locação e abastecimento. As linhas detalham a soma em negrito; não são novos descontos. No BM fechado, o total registrado permanece preservado.'],
      ['Atividades com produção (RDO)', 'Quantidade de atividades com avanço salvo em Lançamentos na data escolhida. Empresa + código da atividade identificam cada atividade. Códigos iguais em empresas diferentes contam separadamente.'],
      ['Contrato total (Medição)', 'Valor integral contratado da empresa selecionada. Soma os itens do contrato uma vez, sem repetir o valor do item em cada atividade. O BM fechado mantém o valor histórico do fechamento.'],
      ['Retorno da solicitação (↶)', 'Ícone ao lado dos botões da solicitação FINALIZADA. Clique uma vez para preparar a confirmação e outra para voltar a CRIADA e editar. A descrição aparece ao passar o mouse.'],
      ['Voltar (tela anterior)', 'Botão no início do menu da obra que refaz o caminho de abas e subabas em sentido contrário. Mantém o caminho ao atualizar a página; não desfaz lançamentos, alterações nem salvamentos. Central de obras continua na faixa escura do topo.'],
      ['Envio automático (Redmine)', 'Destino salvo numa aba (Medição, Equipamentos, Impactos, Pessoal, Inspeção de frentes): o botão "Enviar ao Redmine" usa esse destino. Em Pessoal e Equipamentos, escolha primeiro o período e depois confirme o envio. Nas demais abas, o envio pode ser direto, com um clique. Na engrenagem ⚙ dá para alterar, desligar ou definir o envio só daquela vez.'],
      ['Prévia do PDF (pendente de finalização)', 'PDF de uma solicitação ainda CRIADA, aberto pelo olho da lista ou por "Ver prévia do PDF" na edição. Sai com o alerta em vermelho, marca d\'água e aviso no rodapé. Não fica registrado e não é enviado; só a solicitação FINALIZADA tem o PDF oficial.'],
      ['Solicitação FINALIZADA', 'Solicitação de material ou fixadores com o PDF registrado ("Finalizar solicitação"). Só ela pode ser enviada ao Redmine. Antes disso ela é CRIADA (em edição). Qualquer usuário com edição em Suprimentos finaliza, não só quem criou.'],
      ['Solicitação CANCELADA', 'Pedido cancelado com motivo. Se já tinha sido enviado, o sistema abre uma nova tarefa no Redmine, no mesmo destino, pedindo o cancelamento.'],
      ['Relatório de remessas dos selecionados', 'Relatório da aba Remessas só com as TAGs marcadas: em quais remessas cada item chegou, a quantidade, as datas e o saldo a receber.'],
      ['Ordem de Embarque (OE)', 'Documento da fábrica com o que sai em cada remessa. Cada uma é aberta como tarefa no projeto ORDEM DE EMBARQUE - 198 do Redmine, com o PDF anexado, e aparece em Suprimentos › Remessas em aberto.'],
      ['Enviar por e-mail (relatórios)', 'Botão do Planejamento, da Qualidade e da visualização de qualquer relatório que manda o PDF do relatório em anexo por e-mail. A resposta de quem recebe volta para quem enviou.'],
      ['Enviar ao Redmine (relatórios)', 'Botão da visualização dos relatórios que cria uma tarefa no Redmine com o PDF do relatório anexo, no destino que você configurou.'],
      ['Lançar como (inspeção)', 'Escolha, em cada item não conforme da inspeção de frentes: os dois (padrão: desvio no SESMT e não conformidade na Qualidade), só não conformidade ou só desvio.'],
      ['Alimentação', 'Valor por pessoa por dia de efetivo lançado (seg a qui e sábado R$ 22,50; sexta R$ 28,40). Aparece no relatório de efetivo e é descontado sozinho no BM. A GLOBO AÇOS não tem.'],
      ['Mês de referência do BM', 'O mês cujos dias (01 ao último dia) entram nos descontos do BM: equipamentos, combustível, locação mensal e alimentação. Ex.: BM de 06/11 a 05/12 = novembro. Também é o mês do BM em Contas a pagar.'],
      ['E-mail de envio (SMTP)', 'A caixa de e-mail real do domínio (ex.: rdo@mtecengenharia.net) que o sistema usa para mandar o RDO e os avisos. Sem ela os e-mails podem ser barrados pelas empresas.'],
      ['BM manual', 'Forma de medição em que o avanço de cada atividade é digitado no Boletim, sem vir dos lançamentos de produção.'],
      ['Data de referência', 'O "hoje" do sistema. Os cálculos de previsto, atraso e ritmo usam essa data. Fica no topo da tela.'],
      ['Lançamento', 'Quantidade produzida num dia, por serviço e empresa. É o número oficial da produção.'],
      ['Apontamento', 'Marcar no mapa (ou no 3D) qual peça foi montada. O apontamento lança a produção e baixa o material sozinho.'],
      ['Regularização', 'Apontamento que só registra a peça, sem lançar produção (usado para acertar o mapa).'],
      ['BM (Boletim de Medição)', 'O documento que mede quanto cada empresa executou no período e quanto vai faturar.'],
      ['Catálogo de atividades', 'A lista de atividades do contrato de cada empresa, com quantidade, peso e valor. É a base do BM.'],
      ['TAG', 'O código de cada material (ex.: VM14, FG005). É o mesmo código do desenho e do IFC.'],
      ['Remessa', 'Uma carga de material que chegou na obra (nota fiscal e data de chegada).'],
      ['Fixador', 'Parafuso, porca, arruela, chumbador ou parabolt.'],
      ['IFC', 'O arquivo do modelo 3D exportado do Tekla ou do Trimble Connect. Dele saem as peças, os pesos e as etapas.'],
      ['Frente de montagem', 'Um conjunto de peças com o mesmo prazo de montagem (ex.: cobertura do eixo 01 ao 05).'],
      ['Peça montável', 'A peça que é içada inteira na obra (conjunto do Tekla). Um componente é uma parte dela.'],
      ['Içada / torqueada', 'Içada = a peça foi colocada no lugar. Torqueada = os parafusos foram apertados; só então ela conta como montada.'],
      ['Eixos (01…20 e A…H)', 'As linhas da malha do projeto. Números atravessam o galpão; letras correm ao longo dele. Servem para localizar qualquer peça.'],
      ['5W2H', 'Plano com O quê, Por quê, Onde, Quando, Quem, Como e Quanto de cada atividade.'],
      ['Impacto', 'Algo que atrasou ou parou o trabalho (chuva, falta de material, equipamento quebrado…).'],
      ['Inspeção de frentes', 'Verificação do SESMT, antes do trabalho, dos equipamentos de içamento e das frentes de serviço. Gera o relatório técnico de SST e liberação das atividades.'],
      ['Relatório para o cliente / da gestão', 'Para o cliente: a capa traz a sua empresa e o logo do cliente. Da gestão: uso interno, a capa traz só a sua empresa. Os logos ficam em Configurações › Logos dos relatórios desta obra.'],
      ['Transferência de saldo', 'Passar o saldo de atividades de uma empresa para outra depois de um BM fechado. A atividade igual é somada na empresa que recebe; a que ela não tem entra como nova; tudo fica registrado em Descontos e aditivos.'],
      ['Atividade de execução', 'Atividade que a ESTRUTURA MONTAGENS (fiscalização) recebeu de uma montadora por transferência de saldo. Ela é lançada pela empresa, como numa montadora, e não pelo avanço da obra.'],
      ['Código da inspeção', 'Número único de cada inspeção do SESMT (ex.: ROT-INSP-202601), criado ao salvar e impresso no relatório. Serve para achar e citar a inspeção depois.'],
      ['NR', 'Norma Regulamentadora do Ministério do Trabalho (ex.: NR-11 movimentação de cargas, NR-35 trabalho em altura).'],
      ['Não conformidade (NC)', 'Um serviço feito fora do padrão. A empresa responde com a correção e foto; a gerenciadora aprova ou reprova.'],
      ['RESPONDIDA', 'Situação da não conformidade depois que a empresa envia a resposta. A linha fica AZUL até a gerenciadora aprovar ou reprovar.'],
      ['Destino de envio ao Redmine', 'Em RDO e em Solicitação, use Configurar envio ao Redmine. Escolha o projeto e um subprojeto, inclusive de vários níveis, ou o próprio projeto. Ao mudar o destino, selecione novamente tipo, situação, prioridade e responsável daquele projeto. As preferências ficam no servidor por obra e usuário, separadas entre RDO e solicitações. Salvar não envia uma tarefa e não muda tarefas já enviadas.'],
      ['Solicitação de material', 'Pedido de material para a fábrica feito em Suprimentos › Solicitação. Rascunho é editável; Criar solicitação registra o PDF, muda para Criada e volta à lista. Só depois do envio ao Redmine ela fica Enviada e não muda mais.'],
      ['Chave de acesso à API (Redmine)', 'Código pessoal que o Redmine mostra em Minha conta. Colado em Configurações › Conexão com o Redmine, liga o seu usuário do sistema à sua conta do Redmine: o que você envia sai em seu nome.'],
      ['Saldo e saldo disponível (fixadores)', 'Saldo = planejado − recebido: quanto ainda falta chegar (negativo = chegou acima do planejado). Saldo disponível = recebido − utilizado: quanto ainda há na obra para usar. Utilizado = consumo físico lançado ou, sem ele, a baixa automática pela produção.'],
      ['Solicitação de fixadores', 'Pedido preenchido pela lista de fixadores do catálogo ou por item avulso. Informe a quantidade necessária. Colunas: TAG, nome, planejado, recebido, utilizado, saldo (planejado − recebido), saldo disponível (recebido − utilizado) e solicitação, lidos de Suprimentos. Não calcula por regras nem baixa ou reserva estoque.'],
      ['Nome do PDF da solicitação', 'O arquivo baixado usa o código de registro, por exemplo ROT-SOL-202601.pdf. O mesmo nome é usado no botão Baixar PDF e no download do visualizador.'],
      ['PDF padrão da solicitação', 'Toda nova solicitação gera o PDF automaticamente no layout atual da biblioteca ao clicar em Criar solicitação. Usa A4 paisagem, descrição limpa, a coluna Local entre Descrição do item e Un. e as colunas próprias de materiais ou fixadores. O mesmo documento registrado fica disponível para visualizar, baixar, enviar por e-mail e anexar ao Redmine.'],
      ['PDF da solicitação', 'Agora em A4 paisagem, no padrão da biblioteca, com linhas compactas. A descrição mostra só o nome do item. A coluna Local, logo após a descrição e antes da unidade, informa a localidade/área registrada no item; sem informação, mostra um traço. A coluna Solicitação (quantidade pedida) vem logo depois da unidade, em destaque amarelo. Materiais: solicitação, planejado, recebido, saldo (planejado − recebido), histórico e saldo após a solicitação. Fixadores: solicitação, planejado, recebido, utilizado, saldo, saldo disponível, histórico e saldo após a solicitação. Documento com o código ROT-SOL, solicitante, prazo, entrega, itens, quantidades, pesos e observações. Fica salvo ao criar a solicitação. O olho na lista abre o PDF para visualizar, baixar ou enviar por e-mail. O Redmine recebe exatamente o arquivo registrado. Tabela compacta: a letra da Descrição e do Local diminui sozinha para caber numa linha só (só quebra se o texto for longo demais), linhas mais baixas e colunas de números mais estreitas, com menos páginas.'],
      ['Código da solicitação', 'Número que a solicitação recebe ao ser salva pela primeira vez: ROT-SOL- + ano + sequência (ex.: ROT-SOL-202601). Nunca muda nem é reaproveitado.'],
      ['Peças atrasadas na solicitação', 'Peças vermelhas podem entrar no pedido por mapeamento quando ainda estão fora da obra. O sistema confere a situação anterior à marcação de atraso e os dados atuais de remessas e montagem. Peças a caminho, recebidas, içadas ou torqueadas ficam fora.'],
      ['Mapeamento (3D)', 'Jeito de montar a solicitação marcando uma área no Modelo 3D. Entram peças cinzas e vermelhas atrasadas ainda fora da obra, dentro da seleção, contadas uma vez por peça montável, com TAG, nome, peso e quantidade. Peças a caminho, no canteiro, içadas ou torqueadas não entram.'],
      ['Mapa 3D da seleção', 'Foto da área marcada no Modelo 3D que vai junto da solicitação: vista 3D e vista de cima com eixos e TAGs. Amarelo = solicitadas; azul = já na obra; verde = içadas ou torqueadas; vermelho = atrasadas fora da obra; cinza = na fábrica, a caminho ou sem dado. Entra no PDF, uma página por mapa, com a legenda das cores.'],
      ['Peça solicitada (amarelo)', 'No Modelo 3D, peça que está numa solicitação de material (ROT-SOL) e ainda não saiu da fábrica. O código aparece ao clicar na peça. Quando a carga é lançada em Remessas, ela passa a azul claro (a caminho) ou azul (na obra).'],
      ['Ressalva', 'Observação da gerenciadora ao analisar a resposta. Opcional ao aprovar (fica registrada); obrigatória ao reprovar (é o motivo da correção).'],
      ['RDO', 'Relatório diário de obra: clima, efetivo, produção, máquinas e fotos do dia.'],
      ['Empresa terceirizada', 'Empresa contratada que executa o serviço (EJ, CMM, Globo Aços…). Cada uma vê só os próprios dados.'],
    ],
    passos: [] },

  { id: 'tela', mod: 'ini', aba: 'tarefas', titulo: 'Conhecendo a tela',
    resumo: 'O sistema tem um menu de áreas e abas, uma data de referência que serve de "hoje" para os cálculos e a área de trabalho da aba escolhida.',
    passos: [
      { t: 'O menu lista as áreas (Produção, Suprimentos, Consumo, Financeiro, Gestão). Clique numa área para ver as abas dela e clique na aba para abrir a tela.', alvo: '#sidebar' },
      { t: 'A data de referência define o "hoje" dos cálculos (previsto, atraso, ritmo). Use ‹ › para mudar de semana e "Hoje" para voltar.', alvo: '#refData' },
      { t: 'Seu nome, o link do dashboard e o botão Sair ficam no topo. Em Configurações você troca nome, senha, idioma e tema.', alvo: '#usuarioBox' },
      { t: 'No celular o botão ☰ abre o menu. Nos mapas de apontamento, o toque longo liga o modo pintar e arrastar o dedo marca várias peças.', alvo: '#sidebarToggle' },
      { t: 'Os dados ficam no servidor. Quando outro usuário grava, a sua tela se atualiza sozinha assim que você para de digitar ou clicar.' },
    ],
    dica: 'Se algo não aparecer como esperado depois de uma atualização do sistema, recarregue a página com Ctrl+F5.' },

  { id: 'tarefas', mod: 'ini', aba: 'tarefas', titulo: 'Tarefas e mural da equipe', novo: '2026-12-20',
    resumo: 'A primeira tela do sistema. Cada pessoa tem suas tarefas e lembretes; o administrador pode atribuir tarefas a qualquer usuário.',
    passos: [
      { t: 'Clique em "+ Nova tarefa" (ou use o lembrete rápido). Toda tarefa exige data de início e de conclusão.', alvo: '#btnNovaTarefa' },
      { t: 'Alerta amarelo "Nova Ordem de Embarque": a fábrica abriu uma remessa no Redmine (projeto ORDEM DE EMBARQUE - 198). Clique no PDF para ver o documento e em "Marcar como vista" quando conferir.', alvo: '.rao-alerta', novo: '2026-12-21' },
      { t: 'Ao criar, a tarefa recebe um código TAR-ANO-NÚMERO (ex.: TAR-2026-0001) que não muda. Digite o código na busca para achar a tarefa.', alvo: '#tfBusca' },
      { t: 'Os alertas avisam: ATRASADA, VENCE HOJE e "vence em N dias". Em tarefas atribuídas a você, só a situação e o retorno podem ser alterados.', alvo: '#tfAlertas' },
      { t: 'No "Mural da equipe" todos os usuários conversam e trocam arquivos (até 10 MB). Cada tarefa salva também tem a sua conversa, só para quem participa dela.', alvo: '#tfAbas' },
      { t: 'O ícone 💬 "Mensagens" no topo mostra as conversas não lidas. Clique numa mensagem para ir direto à conversa e responder.', alvo: '#tfChatBtn' },
      { t: '"Relatório de tarefas" gera o PDF por responsável, situação e período.', alvo: '#btnRelTarefas' },
      { t: 'Tudo o que o sistema envia por e-mail chega também na caixa da gestão (gestao@mtecengenharia.net): resposta de não conformidade, reprovação e aprovação, mudança de situação, tarefas, mensagens das conversas e do Mural, RDO e solicitações. Todo dia de manhã chega também o resumo dos prazos vencidos. A caixa é escolhida pelo administrador geral em Painel administrativo › Configurações.', novo: '2026-12-20' },
    ],
    dica: 'O número vermelho ao lado de "Tarefas a fazer" no menu mostra que existe tarefa atrasada ou vencendo hoje.' },

  { id: 'conta', mod: 'ini', aba: 'config', titulo: 'Configurações da conta',
    resumo: 'Tudo o que é pessoal: dados do perfil, senha, idioma, tema e posição do menu. O que você muda aqui vale só para o seu usuário.',
    passos: [
      { t: 'Em "Meu perfil" altere o nome e o e-mail (o e-mail é usado para recuperar a senha). O login não muda.', alvo: '#cfgFormPerfil' },
      { t: 'Em "Conexão com o Redmine" ligue o seu usuário ao Redmine: no Redmine abra Minha conta, em "Chave de acesso à API" clique em Mostrar, copie a chave, cole aqui e clique em Testar e conectar. O sistema confere a chave no Redmine e mostra "Conectado como …". A partir daí você envia RDO e solicitações ao Redmine e usa Tarefas › Redmine em seu próprio nome. A chave fica guardada criptografada; Desconectar apaga a ligação.', alvo: '#cfgRedmine', novo: '2026-12-03' },
      { t: 'Para trocar a senha informe a atual, a nova (mínimo de 8 caracteres) e a confirmação. Depois de 5 erros na senha atual, a troca fica bloqueada por 15 minutos.', alvo: '#cfgFormSenha' },
      { t: 'Escolha o idioma (português, inglês ou espanhol), o tamanho do texto, o tema e a posição do menu. Tema, menu e texto mostram a prévia na hora; o idioma vale depois de salvar.', alvo: '#cfgFormPref' },
    ],
    dica: 'O administrador também pode redefinir a senha de qualquer usuário em Administração › Usuários.' },

  { id: 'central', mod: 'ini', url: 'central.php', titulo: 'Central de obras e painéis da empresa', novo: '2026-11-17',
    resumo: 'Antes de abrir uma obra, quem administra a empresa vê a Central: todas as obras, o financeiro, o comercial (orçamentos e propostas), o RH e as configurações da empresa.',
    passos: [
      { t: 'Em "Obras" estão os cartões de cada obra. Clique numa obra para entrar. "Nova obra" cria uma obra (você vira o administrador dela).' },
      { t: 'O administrador da empresa cria as obras da empresa dele, mesmo que a empresa também trabalhe numa obra de outra construtora. Ao criar, ele é o gerenciador e o executor da obra nova; depois clique em "Criar e enviar documentos" para mandar IFC, listas e orçamento.', novo: '2026-11-18' },
      { t: 'Na tela de documentos não é preciso digitar sigla: o sistema usa a sigla da executora cadastrada na obra ou, sem executora, o nome da sua empresa. Para outra empresa executar, cadastre a executora com nome e sigla no cadastro da obra.', novo: '2026-11-18' },
      { t: '"Painel financeiro" mostra quanto cada obra já mediu, o avanço e o saldo a medir.' },
      { t: '"Painel comercial" guarda os orçamentos e gera a proposta comercial em PDF. Proposta aprovada pode virar obra com um clique.' },
      { t: '"Painel pessoal (RH)" cadastra colaboradores (com ou sem obra), documentos (ASO, NR…) e mostra a folha por obra.' },
      { t: '"Configurações" troca o logo e as cores dos relatórios, os dados da empresa e os usuários da empresa.' },
    ],
    dica: 'Só administradores veem a Central. Os demais usuários entram direto na obra.' },

  { id: 'painel', mod: 'prod', aba: 'painel', titulo: 'Painel de produtividade e faróis',
    resumo: 'Visão geral do período: quanto estava previsto, quanto foi realizado e onde a obra está atrasada.',
    passos: [
      { t: 'O Painel de produtividade segue o período escolhido na barra (De / até): o previsto vem do planejamento 5W2H e o realizado é tudo o que foi lançado no período, na grade e no BM (inclusive fechamento lateral, telhas e anexos). Atividade executada sem estar no plano aparece marcada como "fora do plano".', aba: 'painel', novo: '2026-11-27' },
      { t: '"Executivo" mostra só o essencial (gestão à vista); "Detalhado" mostra todas as tabelas e planos.', alvo: '#segPainelModo' },
      { t: 'Escolha o período (Semana, Mês, Últimos 30 dias, Obra toda) ou digite as datas. Todos os números do Painel seguem esse período.', alvo: '#barraPeriodo' },
      { t: 'Os cartões resumem previsto × realizado do período.', alvo: '#tiles' },
      { t: 'O farol por empresa e serviço: verde = no previsto, amarelo = no limite, vermelho = atrasado.', alvo: '#tabFarol' },
      { t: 'Clique numa empresa (EJ, CMM, Globo Aços) para ver só os dados dela; "Geral" soma todas.', alvo: '#segPainelEmp' },
      { t: 'O bloco "Planejamento 5W2H" mostra planejado × executado dos planos ativos, com curva S e as atividades atrasadas.', alvo: '#painelPlanos' },
    ],
    dica: 'O número de "Executado" do plano é clicável: abre de onde vem o realizado (colunas da grade e atividades do BM).' },

  { id: 'semana', mod: 'prod', aba: 'semana', titulo: 'Programação semanal',
    resumo: 'A semana da data de referência, dia a dia, comparando a meta de cada serviço com o que foi lançado.',
    passos: [
      { t: 'Cada célula mostra realizado / meta do dia. Dias futuros mostram o planejado; dias passados sem lançamento aparecem em vermelho.', alvo: '#tabSemana' },
      { t: '"Planejado para entrar nesta semana" lista o que está previsto para começar.', alvo: '#planejado' },
      { t: '"Impactos registrados na semana" mostra o que atrapalhou a produção.', alvo: '#impSemana' },
    ] },

  { id: 'lanc', mod: 'prod', aba: 'lanc', titulo: 'Lançamentos de produção',
    resumo: 'A grade onde se lança a produção por dia, serviço e empresa. É o número oficial da produção.',
    passos: [
      { t: 'Escolha a empresa na barra de abas (EJ, CMM, Globo Aços…). Cada empresa tem seus serviços.', alvo: '#segEmpresas' },
      { t: 'No celular, as atividades aparecem em cartões. Toque em Lançar produção para abrir o formulário de atividade, data e quantidade. No computador, a grade semanal também continua disponível.', alvo: '#btnLancarProducao' },
      { t: 'No formulário, toque no ícone de calendário para selecionar a data. Informe o total executado no dia e salve. Ao corrigir um dia preenchido, o valor substitui o total anterior; não é uma soma adicional.' },
      { t: 'O aviso ao lado de Salvar mostra "Tudo salvo no sistema" ou quantos lançamentos ainda estão pendentes.', alvo: '#pendTxt' },
      { t: 'Clique em Salvar para gravar ou em Descartar para desfazer o que ainda não foi salvo.', alvo: '#btnSalvar' },
      { t: 'O que é apontado em "Apontar montagem" soma sozinho na coluna principal do serviço: em Lançamentos o total é sempre um só.' },
      { t: '"Relatório de produção" gera o PDF da empresa escolhida, só com as atividades que tiveram avanço no período.', alvo: '#btnRelLanc' },
    ],
    dica: 'A porcentagem "% do contrato" compara cada atividade com o valor total do contrato da empresa.' },

  { id: 'apont', mod: 'prod', aba: 'apont', titulo: 'Apontar montagem (mapa)',
    resumo: 'Marque no mapa as peças montadas (joists, vigas, contraventamento, telhas…). O apontamento lança a produção e baixa o estoque automaticamente.',
    passos: [
      { t: 'Telhas do fechamento lateral e dos oitões: cada telha vale 1,00 m de largura × a altura dela no projeto (prancha de paginação). Ex.: telha de 7,34 m = 7,34 m². A tela mostra os m² da seleção e é esse valor que entra em Lançamentos e na Medição. As telhas já apontadas foram recalculadas sozinhas.', novo: '2026-12-31' },
      { t: 'Telhas do Vestiário e do Refeitório (Anexos): cada telha apontada vale 11,27 m² (23 m de comprimento × 0,49 m de largura), porque a atividade do catálogo é em m². Ao selecionar as telhas, a tela já mostra o total em m² (ex.: 3 telhas = 33,81 m²) e é esse valor que entra em Lançamentos e na Medição. As telhas apontadas antes desta regra, que tinham entrado como 1 m² cada, foram corrigidas sozinhas.', novo: '2026-12-31' },
      { t: 'ESTRUTURA MONTAGENS aparece em amarelo nos mapas e pode ser escolhida em "Empresa que montou". O que ela aponta (joists, vigas, telhas…) entra no avanço da obra e na medição dela.', alvo: '#segApEmp', novo: '2026-12-22' },
      { t: 'Anexos (Portaria, Refeitório, Vestiário…): na barra do topo, em "Empresa que montou", escolha quem montou (ex.: ESTRUTURA MONTAGENS). A lista de atividades mostra só as dessa empresa, inclusive as que ela recebeu por transferência (selo "execução"), e a atividade do produto vem sugerida pelo IFC. Atividade que foi toda repassada a outra empresa (quantidade zero) e atividade de fiscalização não aparecem.', alvo: '#segAxEmp', novo: '2026-12-23' },
      { t: 'Peça dos anexos apontada na empresa errada: em "Últimos apontamentos", marque as linhas e clique em "Trocar empresa que montou". Escolha a atividade da empresa certa; a produção sai da atividade antiga e entra na nova, no mesmo dia. A mesma peça não pode ser apontada duas vezes na mesma atividade da obra, nem por empresas diferentes.', alvo: '#apHistBarra', novo: '2026-12-23' },
      { t: 'Mapa geral (todas): mostra, só para consulta, tudo o que já foi apontado — joists, vigas, contraventamento, fechamento lateral, marquise, telhas, perfilagem e os anexos — na cor de quem montou.', aba: 'apont', novo: '2026-11-25' },
      { t: 'Anexos (peças): planta de cada prédio (Eclusa, Portaria, Refeitório, Vestiário) com as peças do IFC. Escolha o produto, confira a atividade sugerida pelo IFC, clique nas peças e salve. A peça apontada fica montada também no Modelo 3D; a peça marcada como içada no 3D aparece aqui como montada.', aba: 'apont', novo: '2026-11-25' },
      { t: 'Fechamento lateral: o mapa mostra o desenho do IFC. Nos lados A e H (vista lateral) e nos oitões (vista frontal) aparecem os pilares dos eixos (linha cheia), os pilares intermediários (tracejado), as terças na altura real, os espaçadores e os suportes de terça. Cada trecho vai de um pilar ao próximo: nos lados A e H do eixo ao pilar intermediário (ex.: 07-07a e 07a-08), nos oitões entre os pilares (ex.: A-A1, A1-A3, A3-B). Cada trecho lança 1 vão. Clique no trecho para selecionar. O RDO mostra o mesmo desenho, com o que foi feito no dia, antes e o pendente.', aba: 'apont', novo: '2026-11-24' },
      { t: 'Quem montou: aparece toda empresa que tem o serviço daquele mapa OU a atividade no catálogo do BM (cadastrada ou copiada de outra empresa). Se a empresa não tem a coluna de produção, o apontamento entra direto na medição (BM) da atividade dela.', aba: 'apont', novo: '2026-11-24' },
      { t: 'Escolha o tipo de apontamento: joists e vigas, contraventamento, telhas da cobertura, perfilagem ou telhas do fechamento.', alvo: '#segApModo' },
      { t: 'Contraventamento: ao salvar, cada kit em X soma 2 un, cada C (CTH06) soma 1 un e o T (tirante) não soma, como no contrato (mapa inteiro = 448 un), na atividade "Contraventamentos de pilares intermediários" da empresa que montou. Excluir o apontamento devolve a quantidade.', aba: 'apont', novo: '2026-12-02' },
      { t: 'Nos oitões dos eixos 01 e 20, as telhas do fechamento são bipartidas: clique ou arraste sobre a peça inferior ou superior para lançar somente a que foi montada. O nome do trecho seleciona todas as peças pendentes. Apontamentos antigos da coluna inteira continuam cobrindo as duas peças, sem duplicar o avanço.', aba: 'apont', alvo: '#segApModo', novo: '2026-12-22' },
      { t: 'Telhas da cobertura, perfilagem e telhas do fechamento são lançadas em m²: o valor entra na hora em Lançamentos (na atividade do catálogo da Globo Aços, ex.: "Instalação das telhas") e na Medição (BM). Excluir o apontamento devolve nos dois.', aba: 'apont', novo: '2026-11-30' },
      { t: 'Escolha a empresa que montou e a data. A empresa precisa ter o serviço no catálogo.', alvo: '#apBarra' },
      { t: 'No mapa, clique numa peça para marcar; arraste para marcar várias. No celular, toque longo e arraste.', alvo: '#apMapa' },
      { t: 'Em mapas largos (marquise, fechamento, telhas) você pode rolar para o lado e ir marcando: o mapa continua na mesma posição a cada peça marcada, não volta para o começo.', alvo: '#apMapa', novo: '2026-12-18' },
      { t: 'Confira os "efeitos" antes de salvar: produção que será lançada e material que será baixado.', alvo: '#apEfeitos' },
      { t: 'Salve. "Regularização" registra a peça sem lançar produção. Em "Últimos apontamentos" você filtra e exclui — excluir devolve produção e estoque.', alvo: '#tabApHist' },
      { t: '"Baixar mapa" gera a imagem do mapa na visualização padrão.', alvo: '#btnBaixarMapa' },
    ],
    dica: 'Uma peça já apontada não pode ser apontada de novo na mesma atividade; o sistema avisa.' },

  { id: 'qualidade', mod: 'qua', aba: 'qualidade', titulo: 'Não conformidades (Qualidade)', novo: '2026-12-21',
    resumo: 'A gestão registra a não conformidade da empresa; a empresa responde no prazo; a linha fica AZUL com o status RESPONDIDA (aguardando aprovação); a gerenciadora aprova ou reprova, com ressalva.',
    passos: [
      { t: 'Em Checklist, escolha um dos três mapas independentes: Eixos verticais (1–20, de A a F), Eixos horizontais (A e F, entre eixos consecutivos) ou Ruas (19 espaços entre eixos). Clique no local e informe executor, programação e datas reais de fixação, torque e pintura. Nenhum iniciado = vermelho; execução parcial = azul; os três OK = verde. Cada mapa tem Gantt próprio com uma linha por local: as barras F (fixação), T (torque) e P (pintura) ficam vermelhas quando pendentes, azuis em andamento e verdes quando concluídas. Responsável, período e filtro de status aparecem na mesma tabela. O Relatório PDF mantém esse formato. Nos locais do cronograma 11–20, as ruas são consolidadas automaticamente pelos quatro limites; os demais registros continuam independentes.', alvo: '[data-qual-sub=checklist]', novo: '2026-12-15' },
      { t: 'Na ficha do local do checklist, "Quem está executando" tem duas partes: escolha a Empresa executora na lista (as empresas do catálogo de atividades da obra) e escreva o nome do Colaborador. Se você mudar o previsto de um item para antes ou depois do período do local, o período planejado do local se ajusta sozinho e a ficha salva normalmente. As atividades do escopo não aparecem mais na ficha: o escopo do local fica como foi programado.', alvo: '[data-qual-sub=checklist]', novo: '2026-12-21' },
      { t: 'Na ficha do local, ao preencher o início real de fixação, torque ou pintura, a situação do item muda sozinha para Em andamento; ao preencher o término real, muda para OK. Assim, quem informa as datas não precisa trocar a situação à mão para salvar.', aba: 'qualidade', novo: '2026-12-24' },
      { t: 'Errou ao preencher um trecho? Na ficha do local, o botão "↺ voltar" ao lado da situação recua o item uma etapa (OK volta para Em andamento e apaga o término real; Em andamento volta para Pendente e apaga o início real). "Desfazer a execução deste local" (dois cliques) volta os três itens para Pendente. Escreva o motivo na observação e clique em Salvar.', alvo: '[data-qc-voltar]', aba: 'qualidade', novo: '2026-12-24' },
      { t: 'No cronograma das equipes, cada trecho começa depois do fim do anterior. Se você mudar o término planejado de um trecho, ao salvar todos os trechos seguintes da mesma equipe (eixos verticais ou horizontais) acompanham: vão para frente se a data foi para mais tarde e para trás se foi para mais cedo, na mesma quantidade de dias de trabalho. Um aviso mostra quantos trechos foram deslocados.', aba: 'qualidade', novo: '2026-12-24' },
      { t: 'As não conformidades automáticas do checklist (item atrasado) acompanham as datas: se você corrigir as datas e o item deixar de estar atrasado, a não conformidade que a CMM ainda não respondeu é retirada sozinha; se continuar atrasado, o texto dela é atualizado com as novas datas. A que já foi respondida ou concluída continua na Qualidade.', aba: 'qualidade', novo: '2026-12-24' },
      { t: 'Na gestão da obra, use Programar 11–20 para registrar o cronograma com início em 21/12/2026: responsável CMM, uma equipe vertical com três dias por eixo e uma horizontal com um dia por lado, alternando A e F, até o eixo 20 e a rua 19 (19–20). Trabalha de segunda a sexta, sem recesso. A rua é somente consulta e só termina quando fixação, torque e pintura estiverem OK nos dois verticais e nos horizontais A e F. A data final real será a última dos itens nos quatro limites. O sistema bloqueia sobreposição da equipe e não sobrescreve execução existente.', alvo: '[data-qc=schedule]', novo: '2026-12-15' },
      { t: 'No topo da tela ficam, à esquerda, as sub-abas (Dashboard, Checklist e Não conformidades) e, à direita, os botões "Relatório de qualidade geral", "Relatório de não conformidades" e "+ Nova não conformidade".', alvo: '#qualRel', novo: '2026-12-15' },
      { t: '"Enviar por e-mail" (no topo, ao lado dos relatórios): escolha "Relatório de qualidade geral" ou "Relatório de não conformidades" (este pede antes os filtros de empresa, situação e período). Depois informe os e-mails, o assunto e a mensagem: o relatório vai em PDF anexo e a resposta volta para você.', alvo: '.qual-email-menu', novo: '2026-12-21' },
      { t: 'No Dashboard, o quadro "Checklist de qualidade · CMM" mostra os locais liberados, em andamento e não iniciados, os itens atrasados e as não conformidades do checklist. Embaixo, a tabela "Serviços pendentes por local" traz cada local com fixação, torque e pintura (OK, em andamento, pendente ou ATRASADO com o código da NC). Marque "mostrar todos os locais" para ver também os liberados.', alvo: '.qual-chk', novo: '2026-12-15' },
      { t: 'Empresa (CMM): abra Qualidade › Checklist, escolha o mapa e clique no local (ou em "Responder execução"). Para cada item (fixação, torque e pintura) informe a situação e as datas reais em que foi feito, escreva em "Descrição do que foi feito" e clique em "Enviar resposta da execução". O planejado e o escopo são da gestão e ficam travados. A resposta aparece no local como "Resposta da CMM", com o nome e a data, e a gestão acompanha no Dashboard. As não conformidades do local são botões: clique para abrir e responder.', alvo: '[data-qual-sub=checklist]', novo: '2026-12-15' },
      { t: 'Item de checklist atrasado (término previsto já passou e o item não está OK) abre sozinho uma não conformidade para a CMM, com o local, a data e a descrição do atraso, e prazo de 3 dias para responder. É uma NC por item nos mapas vertical e horizontal; a rua não abre outra: mostra as NCs dos seus quatro limites. A NC é aberta quando a gestão abre a Qualidade.', novo: '2026-12-15' },
      { t: 'Avanço por rua: cada rua vale 100%, sendo fixação 30%, torque 30% e pintura 40%. Cada item conta pelos quatro limites da rua (os dois eixos verticais e os trechos A e F) com o item OK: 2 de 4 limites = 50% do item. Ex.: fixação em 2 limites, torque e pintura em 1 = 15 + 7,5 + 10 = 32,5%. O número geral é a média das ruas ainda em aberto (abaixo de 100%). Aparece no cartão "Avanço das ruas em aberto", no mapa 3 · Ruas (tabela "Avanço por rua"), no Dashboard de Qualidade e nos relatórios de checklist e de qualidade geral. Item em andamento ainda não soma.', alvo: '#qualCorpo', novo: '2026-12-15' },
      { t: '"Relatório de qualidade geral" é o relatório completo: resumo, os três mapas do checklist com os serviços pendentes por local, as não conformidades tratadas (concluídas e respondidas) com as fichas antes × depois e as pendentes.', alvo: '#qualRelGeral', novo: '2026-12-15' },
      { t: 'Em Checklist, o botão "Relatório de checklist" gera o documento com os três mapas (vertical, horizontal e ruas): para cada mapa, o desenho, a execução por local (equipe, datas planejadas e reais de fixação, torque e pintura) e o Gantt; no fim, os itens atrasados com a não conformidade aberta. Também dá para tirar só o mapa aberto ou só o local selecionado.', alvo: '[data-qc=report]', aba: 'qualidade', novo: '2026-12-15' },
      { t: 'Gestão: clique em "+ Nova não conformidade", escolha a empresa responsável, descreva, informe o local, anexe as fotos do "antes" e defina o PRAZO PARA RESPONDER.', alvo: '#qualNova' },
      { t: 'A empresa recebe a não conformidade como alerta: o sistema abre direto na aba Qualidade dela, com o contador vermelho no menu e um aviso por e-mail.', alvo: '#qualCorpo' },
      { t: 'Empresa: abra a não conformidade, escreva o que foi corrigido e anexe a(s) foto(s) do "depois". "Salvar rascunho" guarda o texto para terminar depois, sem enviar.' },
      { t: 'Empresa: quando terminar, clique em "Salvar e enviar resposta" antes do prazo. A linha da não conformidade fica AZUL, com o status RESPONDIDA (aguardando a aprovação da gerenciadora).', alvo: '#qualCorpo' },
      { t: 'O Relatório de não conformidades (e o Relatório de qualidade geral) usa as mesmas cores na tabela e na faixa do título de cada ficha, com a legenda das cores acima da tabela.', novo: '2026-12-29' },
      { t: 'Cores da lista de não conformidades: LARANJA = pendente (aguardando a resposta da empresa ou em andamento, ainda no prazo); VERMELHO = atrasada (o prazo para responder venceu sem resposta); AZUL = respondida, esperando a análise da gerenciadora; VERDE = concluída (aprovada). Assim dá para ver de longe o que precisa de ação.', alvo: '#qualCorpo', novo: '2026-12-26' },
      { t: 'Gerenciadora (administrador): abra a linha azul (botão "Analisar"), confira o texto e as fotos e escreva a ressalva, se houver.' },
      { t: '"✔ Aprovar" conclui a não conformidade. A ressalva é opcional; quando escrita, aparece como "com ressalva" na lista, na ficha e no relatório.' },
      { t: '"✖ Reprovar" devolve para a empresa corrigir. Aqui a ressalva é obrigatória: ela vira o motivo que a empresa vê em vermelho.' },
      { t: 'Marque as caixas das linhas para gerar o relatório só das não conformidades escolhidas ("Relatório dos selecionados").' },
      { t: 'Uma não conformidade pode ter mais de uma empresa: cada uma responde a sua parte, e ela só fica RESPONDIDA para a gerenciadora quando todas responderem. A empresa que já respondeu a sua parte já vê a linha azul.' },
      { t: 'O botão "Relatório" abre a janela em 4 passos: 1. Empresa (todas ou uma); 2. Situação (marque um ou mais quadros; nenhum marcado = todas); 3. Período de registro (em branco = desde o início); 4. Conteúdo (fichas antes × depois com fotos). Depois clique em "Visualizar relatório".', alvo: '#qualRel', novo: '2026-12-07' },
      { t: '"Relatório de não conformidades" gera o geral ou o de uma empresa, com ANTES × DEPOIS lado a lado (descrição e fotos); o botão "Relatório" de cada linha gera a ficha individual para assinatura. Ambos saem em PDF.', alvo: '#qualRel' },
      { t: 'No relatório, cada ficha tem contorno VERMELHO no lado "Antes" (a não conformidade e as fotos do registro) e contorno VERDE no lado "Depois" só quando a empresa já enviou a resposta (texto e fotos da correção). NC aguardando resposta fica com o lado "Depois" CINZA, com o título "aguardando resposta".', novo: '2026-12-16' },
    ] },

  { id: 'inspecao', mod: 'qua', aba: 'sesmtocorr', titulo: 'Inspeção de frentes de serviço (SESMT)', novo: '2026-12-18',
    quem: 'Técnico de segurança (SESMT) e engenharia', quando: 'Todo dia, antes de liberar as frentes de içamento e montagem.',
    resumo: 'O técnico marca cada item da inspeção como OK, não conforme ou não se aplica, anexa as fotos e o relatório técnico de SST e liberação das frentes sai pronto.',
    passos: [
      { t: 'As fotos anexadas a cada frente aparecem no tópico de liberação dessa mesma frente/empresa. Fotos gerais da frente, fotos dos itens e registros de antes e depois ficam juntos, com legenda e número de evidência. Uma foto de item ainda sem avaliação também aparece, identificada como tal; ela não libera a frente automaticamente. Na seção de intervenções, consulte a referência às fotos da frente.', novo: '2026-12-18', alvo: '[data-i=gerar]' },
      { t: 'Na lista Colaborador responsável da inspeção, escolha Adicionar novo colaborador. Informe somente o nome e a empresa e clique em Salvar e selecionar. O cadastro fica guardado em Colaboradores para os próximos lançamentos; documentos e demais dados são complementados depois. Se o mesmo nome já existir na empresa, o sistema seleciona o cadastro existente.', novo: '2026-12-16', alvo: '[data-p$=colaborador_id]' },
      { t: 'Ao adicionar Desvio ou Não conformidade, selecione a empresa responsável (Rótula, CMM Construtora ou Globo Aços) e depois o colaborador dessa empresa. Esses campos também aparecem nos itens não conformes do checklist. Cada ocorrência usa a sua atribuição, independentemente da empresa do cabeçalho. Para trocar a empresa, selecione novamente o colaborador. O relatório mostra os dois. Registros anteriores mantêm seu histórico.', novo: '2026-12-16', alvo: '[data-i=add-reg]' },
      { t: 'Na lista e na barra da inspeção há "Enviar ao Redmine": envia o relatório daquela inspeção. A engrenagem ⚙ configura o envio automático (destino salvo, um clique) ou define o envio só desta vez.', novo: '2026-12-04' },
      { t: 'Abra SESMT GERAL › Ocorrências e clique na sub-aba "Inspeção de frentes". Depois clique em "+ Nova inspeção".' },
      { t: 'Preencha a data, a empresa executante, o contratante e o local. Tudo é salvo sozinho enquanto você digita.' },
      { t: 'Escolha o responsável técnico do SESMT e o da engenharia nas listas. Se o nome não estiver lá, use "+ Cadastrar novo…": ele fica salvo e toda inspeção nova já vem com os últimos responsáveis, a empresa executante e o apoio usados (em qualquer computador ou celular); é só trocar se mudar. A gestão tira nomes da lista em "Itens do checklist".' },
      { t: 'Capa do relatório: a mesma dos demais relatórios para o cliente (sua empresa e o logo do cliente de Configurações › Logos dos relatórios desta obra). Só se a obra não tiver logo do cliente, informe aqui o nome (ex.: LYON) ou envie o logo.' },
      { t: 'Em cada equipamento de guindar, escolha o equipamento na lista (são os cadastrados em Consumo › Equipamentos; a locadora vem junto), informe o prefixo e marque os itens do checklist. "Marcar restantes como OK" marca de uma vez o que ainda está em branco.' },
      { t: 'Em cada frente de serviço, informe o encarregado, o operador e o rigger e marque os itens: isolamento, sinalização, rigging, EPI, trabalho em altura…' },
      { t: 'Item com problema: clique em "Não conf.", escreva o que foi encontrado e a ação corretiva, anexe a foto do ANTES e a do DEPOIS e escolha a situação. Pendente deixa a frente NÃO LIBERADA.' },
      { t: 'Cada item não conforme tem "Lançar como". O padrão é "Desvio e não conformidade": vira desvio em SESMT › Ocorrências › Desvios e incidentes (conta no Dashboard) e entra como NOVA em Qualidade › Não conformidades, aguardando a resposta da empresa executante. Dá para escolher "Só não conformidade" ou "Só desvio". As inspeções gravadas antes também mandam suas não conformidades para a Qualidade na primeira vez que a gestão abre a lista de inspeções. Para não conformidade, informe o prazo para a empresa responder (padrão: 3 dias).', novo: '2026-12-04' },
      { t: 'Seção 4 "Desvios e não conformidades": use "+ Desvio" ou "+ Não conformidade" para registrar algo que não está no checklist (resumo, frente, local, gravidade, prazo, responsável, o que foi encontrado, a ação e fotos). Ao salvar, o desvio vai para Ocorrências e a não conformidade aparece na Qualidade com código NC-… (o selo mostra o código e a situação).', novo: '2026-12-04' },
      { t: 'A não conformidade lançada pela inspeção leva as fotos do ANTES para a Qualidade e acompanha o que você corrigir na inspeção enquanto a empresa não responder. Depois da resposta, ela segue só na Qualidade. Só a gestão lança não conformidades: o usuário de empresa registra desvios.', novo: '2026-12-04' },
      { t: 'Cada desvio entra sozinho em Ocorrências › Desvios e incidentes e conta no Dashboard. Corrigida = desvio tratado. Altere pela inspeção: ela atualiza o desvio a cada gravação.' },
      { t: 'Use o botão 📷 do item (ou "Foto geral" do equipamento/frente) para anexar as evidências. A legenda e a hora de cada foto podem ser ajustadas embaixo dela.' },
      { t: 'Clique em "Gerar relatório": o texto, a numeração das evidências, o quadro de conformidade por NR e o encerramento saem montados. Confira e baixe em PDF.' },
      { t: 'Cada inspeção ganha um código próprio (ROT-INSP-202601, 202602…) na primeira vez que é salva. O código fica gravado, aparece na lista, na capa e na ficha do relatório e no nome do arquivo PDF. Ele não muda e não se repete, mesmo em cópias.' },
      { t: 'No dia seguinte, use "Copiar" na lista: a nova inspeção já vem com os mesmos equipamentos e frentes, sem as marcações e as fotos.' },
      { t: 'Gestão: o botão "Itens do checklist" permite incluir itens, mudar o texto e as NRs ou desativar um item. Item desativado some das inspeções novas; as antigas continuam com ele.' },
    ],
    dica: 'A empresa terceirizada vê e preenche só as inspeções dela. Quem só consulta pode abrir e gerar o relatório, mas não altera.' },

  { id: 'sesmtequip', mod: 'qua', aba: 'sesmtocorr', titulo: 'Equipamentos no SESMT: documentos e checklist mensal', novo: '2026-12-16',
    quem: 'Técnico de segurança (SESMT)', quando: 'Uma vez por mês em cada equipamento, e sempre que precisar conferir um documento (ART, laudo, plano de rigging).',
    resumo: 'Lista dos equipamentos da obra com os documentos (sem valores e sem uso) e um checklist de inspeção por mês, com fotos e relatório.',
    passos: [
      { t: 'Abra SESMT GERAL › Ocorrências e clique na sub-aba "Equipamentos". Aparecem os equipamentos ativos cadastrados em Consumo › Equipamentos, sem valores e sem uso.', novo: '2026-12-16' },
      { t: 'Em Documentos, as etiquetas ART, Laudo, Manutenção e Rigging mostram a situação: verde em dia, amarelo vence em 30 dias, vermelho vencido, riscado não anexado. Clique em "Ver documentos" para abrir ou baixar cada arquivo.', novo: '2026-12-16' },
      { t: 'Para incluir um documento pelo SESMT, clique em "+ Inserir documento" na linha do equipamento (coluna Documentos). Abre uma janela: escolha o tipo (ART, laudo, plano de manutenção, plano de rigging… ou OUTRO, digitando o nome), escreva a descrição se quiser, informe a validade e escolha o arquivo (PDF, imagem, Word, Excel, ZIP, DWG/DXF ou texto, até 15 MB). Clique em "Inserir documento". É o mesmo cadastro de Consumo › Equipamentos: o documento aparece nos dois lugares. "Ver N documento(s)" mostra a lista com Abrir, Baixar e Excluir (dois cliques).', alvo: '[data-q="doc-novo"]', novo: '2026-12-17' },
      { t: 'Escolha o mês no topo e clique em "Preencher checklist" na linha do equipamento. Os itens mudam conforme o tipo: equipamento de guindar, plataforma (PTA) ou máquina.', novo: '2026-12-16' },
      { t: 'Marque cada item como OK, Não conf. ou N/A ("Marcar restantes como OK" marca o que está em branco). No item não conforme, escreva o que foi encontrado. Use o 📷 do item ou "Foto geral do equipamento" para o registro fotográfico e clique em "Salvar checklist".', novo: '2026-12-16' },
      { t: 'Resultado: APTO (sem item não conforme), NÃO APTO (algum item não conforme) ou EM PREENCHIMENTO (falta responder item). Um checklist por equipamento por mês.', novo: '2026-12-16' },
      { t: '"Checklist em branco" gera a folha para imprimir e preencher no campo, com as caixas OK, NC e N/A. Depois lance as respostas e as fotos no sistema.', novo: '2026-12-16' },
      { t: 'Relatórios: "Relatório" do checklist (um equipamento), "Relatório dos checklists do mês" (todos do mês, com resumo) e "Relatório de equipamentos e documentos" (situação dos documentos e do checklist). Todos abrem na visualização e baixam em PDF.', novo: '2026-12-16' },
    ],
    dica: 'O usuário de empresa vê só os equipamentos de que a empresa dele é responsável.' },

  { id: 'sesmtdesvio', mod: 'qua', aba: 'sesmtocorr', titulo: 'Relatório de desvio de segurança e fotos do desvio', novo: '2026-12-16',
    quem: 'Técnico de segurança (SESMT) e engenharia', quando: 'Depois de registrar e tratar um desvio, para enviar ao cliente ou arquivar.',
    resumo: 'Cada desvio tem fotos e um relatório pronto no modelo da Rótula: ficha, registro da ocorrência, medidas adotadas, acompanhamento, assinaturas e anexo fotográfico.',
    passos: [
      { t: 'Abra SESMT GERAL › Ocorrências › Desvios e incidentes. Na linha de cada desvio, ao lado de Editar, há o botão "Relatório".', novo: '2026-12-16' },
      { t: 'No desvio, preencha o resumo (título do relatório), a hora, a atividade, a fiscalização (em branco vale o cliente da obra) e quem assina pela engenharia e pelo SST (em branco valem os responsáveis padrão da inspeção de frentes).', novo: '2026-12-16' },
      { t: 'Em "Medidas adotadas", clique em "+ Adicionar medida" e informe a data, o título (ex.: Paralisação imediata) e a descrição de cada passo. Escreva também o "Acompanhamento recomendado". Clique em Salvar.', novo: '2026-12-16' },
      { t: 'Abra o desvio de novo e use "📷 Anexar fotos". Em cada foto ajuste a legenda, a data, a hora e a etapa (o título do grupo no anexo, ex.: Reorientação em campo). Sem etapa, vale o título da medida do mesmo dia.', novo: '2026-12-16' },
      { t: 'Desvio que veio da inspeção de frentes já traz a referência (código ROT-INSP) e as fotos daquele item da inspeção: elas entram sozinhas no anexo fotográfico.', novo: '2026-12-16' },
      { t: 'Clique em "Relatório" (ou "Relatório do desvio (PDF)" dentro do desvio): confira a visualização e clique em Baixar PDF.', novo: '2026-12-16' },
    ],
    dica: 'A empresa terceirizada vê e gera o relatório só dos desvios dela.' },

  { id: 'rdo', mod: 'prod', aba: 'rdo', titulo: 'Relatório diário de obra (RDO)', novo: '2026-12-21',
    resumo: 'Registro do dia: clima, observações e fotos com comentário. Gera um RDO para o cliente e outro, mais completo, para a gestão.',
    passos: [
      { t: 'Para conferir a produção do dia, veja Atividades com produção. Cada atividade com quantidade maior que zero em Lançamentos entra no RDO da data, identificada pela empresa. Se EJ e CMM avançaram na mesma atividade, contam duas atividades, uma de cada empresa. A mesma atividade lançada várias vezes no dia conta uma vez. Tela, PDF do cliente, PDF da gestão e resumo do e-mail usam a mesma contagem. No relatório de período, a atividade de cada empresa conta uma vez no período.', alvo: '#rdoCorpo', novo: '2026-12-07' },
      { t: 'Os mapas de montagem do RDO agora trazem também o fechamento lateral (estrutura): cada trecho dos lados A e H e cada faixa dos oitões aparece como feito no dia, já feito antes ou pendente.', aba: 'rdo', novo: '2026-11-24' },
      { t: 'Escolha o dia com as setas ou o calendário.', alvo: '#rdoCorpo' },
      { t: 'Anote clima e observações. Há campos separados para o cliente e para a gestão; gravam ao sair do campo.' },
      { t: 'Envie as fotos do dia e escreva um comentário em cada uma. A tela reduz a foto antes de enviar.' },
      { t: '"RDO para o cliente" mostra produção, efetivo, máquinas, mapas de montagem e fotos, sem valores. "RDO para a gestão" soma o financeiro e os impactos em aberto. Ambos saem em PDF.' },
      { t: 'Inspeção de frentes no RDO: nos dois RDOs (cliente e gestão, inclusive o enviado por e-mail ao cliente), cada inspeção feita no dia em SESMT › Inspeção de frentes aparece no tópico "Inspeções de frentes de serviço", depois da Chegada de material, numa tabela com o código da inspeção (ROT-INSP-…), o responsável pela inspeção e o status (LIBERADA ou NÃO LIBERADA). As fotos da inspeção entram no Registro fotográfico, com o código e a legenda. O relatório completo da inspeção continua no SESMT. Inspeção em preenchimento (nada marcado) não entra.', alvo: '#btnRdoCliente', novo: '2026-12-03' },
      { t: 'Checklist montagem no RDO: nos dois RDOs (cliente e gestão) o tópico "Checklist montagem" lista o que foi executado no dia em Qualidade › Checklist: onde (eixo, trecho ou rua), o que foi feito (fixação, torque e pintura: iniciado, em execução ou concluído no dia), quem executou (empresa e colaborador), a situação do local e a observação. As ruas liberadas no dia também aparecem. Sem registro no dia, o tópico informa que não houve execução.', novo: '2026-12-21' },
      { t: 'O "PDF da gestão" do RDO tem também a seção "Solicitações enviadas ao Redmine": cada solicitação de material ou de fixadores que ficou ENVIADA naquele dia aparece com o código (ROT-SOL-…), o título, a quantidade, o peso, a tarefa do Redmine (#número, com link), o projeto, quem enviou e a hora. O RDO do cliente não mostra essa seção.', alvo: '#btnRdoGestao', novo: '2026-12-03' },
      { t: 'As observações e o clima gravam sozinhos quando você sai do campo. Se aparecer "Observações gravadas. A tela não conseguiu se atualizar agora", o texto já está salvo: só a tela não se atualizou (internet fraca ou servidor ocupado). Toque em Atualizar, no topo, para ver tudo em dia.', novo: '2026-12-17' },
      { t: 'Resultado do envio ao Redmine: em Envio, abaixo de "Enviar à gestão pelo Redmine", aparece só o resultado do dia. Tarefa confirmada = "✔ Tarefa #N" em verde (clique para abrir no Redmine). Envio recusado = "✖ Falha no envio:" em vermelho, com o erro. Um novo clique num RDO já enviado só mostra a tarefa existente, sem criar outra.', alvo: '#btnRdoRedmine', novo: '2026-12-17' },
      { t: 'O administrador clica em "Validar RDO": o dia fica travado (ninguém altera clima, observações nem fotos). "Retirar validação" libera de novo.' },
      { t: 'Em "Envio ao cliente" o administrador cadastra os e-mails do cliente; o RDO validado é enviado em PDF automaticamente.' },
      { t: 'Para o RDO chegar ao cliente (e não ser barrado pelo servidor de e-mail da empresa), o envio precisa sair de uma caixa de e-mail real do domínio. Crie a caixa (ex.: rdo@mtecengenharia.net) no painel da Hostinger e informe o e-mail e a senha dela em Painel administrativo › Configurações › "E-mail de envio do sistema". Use "Enviar e-mail de teste" para conferir.', aba: 'rdo', novo: '2026-11-28' },
      { t: 'Se aparecer "Senha da caixa recusada", a senha da caixa foi trocada no painel da Hostinger. O administrador geral clica em "Atualizar a senha", digita a senha nova, salva e envia o RDO de novo. Caminho: Central de obras › Painel administrativo › Configurações › "E-mail de envio do sistema".', aba: 'rdo', novo: '2026-12-02' },
      { t: 'No bloco de envio aparece só a última tentativa, em uma linha (enviado ou falhou, data, hora e o motivo curto). As tentativas anteriores ficam em "tentativas anteriores": clique para abrir. Passe o mouse na linha para ver os e-mails.', aba: 'rdo', novo: '2026-12-02' },
      { t: 'O RDO sai pela caixa de envio, mas em nome de quem envia (nome e empresa). Quando o cliente clica em "Responder", a resposta vai para o e-mail do seu cadastro (Configurações › Meu perfil). Sem e-mail no cadastro, vale o e-mail da empresa.', aba: 'rdo', novo: '2026-12-02' },
      { t: 'O RDO vai em UM e-mail: os destinatários no "Para" e as cópias no "Cc", e todos veem quem recebeu. O histórico mostra quem aceitou, quem recusou (com o motivo) e por qual caminho saiu.', aba: 'rdo', alvo: '.rdo-envios', novo: '2026-11-28' },
      { t: '"Reenviar vários dias" (menu Envio) lista os RDOs validados e reenvia de uma vez os dias marcados. Já vêm marcados os que nunca foram enviados ou que saíram pelo envio simples do servidor.', aba: 'rdo', alvo: '#btnRdoEmailLote', novo: '2026-11-28' },
      { t: '"Registro por período" junta vários dias num único relatório, com a produção total do período e as fotos.' },
    ] },

  { id: 'plan', mod: 'prod', aba: 'plan', titulo: 'Planejamento 5W2H', novo: '2026-12-21',
    resumo: 'Transforma o cronograma em planos de execução: o que, por quê, onde, quando, quem, como e quanto — com divisão por empresa, curva S e fluxo.',
    passos: [
      { t: 'Ao lado de "Baixar planejamento" fica "Enviar por e-mail": escolha a versão (gestão ou cliente), informe os e-mails (Para e Cópia), o assunto e a mensagem e clique em "Enviar e-mail". O documento vai em PDF anexo; quem responder fala direto com você. Os e-mails usados ficam lembrados para a próxima vez.', alvo: '[data-pl-email]', novo: '2026-12-21' },
      { t: 'Em "Baixar planejamento", escolha "Planejamento completo — gestão" para a análise interna ou "Plano de ação — cliente" para preparar o PDF destinado ao cliente.', alvo: '.pl-doc-menu', novo: '2026-12-07' },
      { t: 'A versão do cliente inclui o gráfico de previsão por data: média simples do percentual planejado das atividades, conforme quantidades, metas diárias e dias úteis, na visão da empresa selecionada. O quadro mostra etapa, atividade, empresa, período, quantidade e término previsto. Mantém as ações, premissas e impactos condicionais, sem as colunas Situação, Real/Previsto e Falta.', novo: '2026-12-07' },
      { t: 'No fechamento lateral, a sequência considerada é: pré-montagem das terças e suportes; instalação das terças; alinhamento; instalação das telhas. As premissas descrevem a ordem do trabalho por trecho.', novo: '2026-12-07' },
      { t: 'Confira a prévia e baixe o PDF para encaminhar ao cliente. O relatório segue o logo de gestão e o logo do cliente cadastrados na obra.', novo: '2026-12-07' },
      { t: 'A "Sugestão do cronograma" mostra, para o período escolhido, o saldo de cada atividade e a taxa por dia necessária.', alvo: '#segPlanSub' },
      { t: 'Marque as atividades e clique em "Criar planejamento": o assistente abre já com quantidades e datas sugeridas.' },
      { t: 'No assistente, ao marcar a caixa de uma atividade a lista fica no mesmo lugar: dá para descer e ir marcando uma atrás da outra.', novo: '2026-12-01' },
      { t: 'No primeiro passo do assistente escolha a "Empresa executora": todas as empresas ou só as que você marcar. Com empresa escolhida, a lista de atividades, as quantidades, os preços e o realizado vêm só do catálogo e da produção dela, e o Who de cada atividade só aceita essas empresas.', novo: '2026-11-27' },
      { t: 'Na "Sugestão do cronograma" também dá para escolher a empresa executora: a sugestão e o plano criado a partir dela ficam só com essa empresa.', alvo: '[data-pl-sug-emp]', novo: '2026-11-27' },
      { t: 'A lista de atividades é a mesma do catálogo e de Lançamentos, com o mesmo nome e código (ex.: "Pré-montagem de joist · 3.1.1-02"). A mesma atividade feita por duas empresas aparece uma vez só, com as duas.', novo: '2026-11-27' },
      { t: 'Cada atividade do planejamento é uma linha do Cronograma (Gantt), com a frente certa (Portaria, Refeitório, Passarelas, Marquises…). A quantidade é a soma do contrato das empresas que executam. A Estrutura Montagens (fiscalização) acompanha o avanço da obra e não soma quantidade. Exemplo: a pré-montagem de joist tem 817 unidades, não o dobro. "Precisa realizar" mostra o saldo a executar da empresa escolhida.', novo: '2026-12-31' },
      { t: 'Em "Qualidade dos dados", a auditoria aponta problemas de contrato e de lançamento. Por exemplo: contrato das montadoras diferente do contrato da fiscalização, lançado acima do contratado, produção sem datas no cronograma, produção antes do início previsto e atividade sem valor no catálogo. Também mostra os contratos de cada empresa.', alvo: '#segPlanSub', novo: '2026-12-31' },
      { t: 'O realizado de cada atividade do plano conta só o que as empresas escolhidas no Who lançaram. Plano da EJ conta só a produção da EJ.', novo: '2026-11-27' },
      { t: 'No plano aberto, escolha a "Empresa" para ver só as atividades dela, com a parte e o realizado dela (curva S e cartões também). Usuário de empresa já vê sempre só o plano e o realizado da própria empresa.', alvo: '#plEmpPl', novo: '2026-11-27' },
      { t: 'Clique no número do realizado para abrir "De onde vem o realizado". Com plano de uma empresa (ou empresa escolhida no plano, no Painel ou na Projeção), a janela mostra só os lançamentos, apontamentos, contrato e realizado dessa empresa. Usuário de empresa vê sempre só a dele.', alvo: '.pl-audit-val', novo: '2026-11-28' },
      { t: 'No 5W2H, a empresa (Who) é obrigatória. Com duas ou mais empresas, divida a produção e o valor entre elas — a soma precisa fechar com a quantidade.' },
      { t: '"Salvar como rascunho" guarda o plano sem publicar. Só planos publicados entram no Painel, nos faróis e na Projeção.' },
      { t: 'Em "Planos 5W2H" abra o plano para ver a curva S, o que falta, a liberação do fluxo e o botão "Baixar planejamento".' },
    ],
    dica: 'O assistente guarda um rascunho automático no navegador: se a página recarregar, ele é retomado.' },

  { id: 'avanco', mod: 'prod', aba: 'avanco', titulo: 'Avanço físico, Gantt e Dashboard cliente', novo: '2026-12-14',
    resumo: 'Três formas de olhar o andamento: por contrato, no cronograma e como o cliente enxerga.',
    passos: [
      { t: 'Clique em Baixar cronograma (PDF) para abrir a prévia do cronograma escolhido em Estrutura ou Cobertura. Em Geral, escolha Geral (todas as empresas visíveis), Estrutura ou Cobertura e a data de referência antes de abrir a prévia. O Geral reúne todas as atividades visíveis da obra. O cabeçalho informa o menor início e o maior fim planejados das atividades, além do aviso de que o cronograma está sujeito a alterações. A prévia permite baixar o PDF ou imprimir no mesmo layout dos outros relatórios, em paisagem, com todas as frentes, quantidades e avanço. Atividades sem datas continuam identificadas. Estrutura exibe CMM no cabeçalho e mantém a base EJ + CMM. Fechar a prévia preserva a tela e os filtros.', alvo: '#btnGanPdf', aba: 'gantt', novo: '2026-12-14' },
      { t: 'Escolha o cronograma no topo do Gantt: Estrutura usa os catálogos e os avanços da EJ + CMM; Cobertura usa os da Globo Aços. Geral consolida todas as empresas. Quantidades, percentuais, frentes e indicadores acompanham a visão escolhida. As datas existentes são aproveitadas. Em Alterar datas, uma edição em Estrutura não muda Cobertura, e vice-versa. Atividades sem datas continuam sinalizadas até receberem início e fim. A escolha do cronograma fica guardada nesta sessão, por obra.', alvo: '#segGanEscopo', aba: 'gantt', novo: '2026-12-14' },
      { t: 'No Gantt, o catálogo da CMM e da Globo Aços organiza as atividades. A quantidade contratada soma as parcelas das empresas visíveis, inclusive a parte mantida na EJ após transferências. Cada etapa tem sua própria linha e unidade: un, vão, m ou m². O percentual de cada linha é a quantidade realizada dividida pela contratada. O avanço consolidado, os totais por frente e o PDF ponderam esse progresso pelo peso da atividade no item e pela participação do item no contrato, conforme o catálogo; não usam média simples. As parcelas das empresas são ponderadas separadamente antes da consolidação. Atividades com peso zero não aumentam o avanço consolidado. Lançamentos das três empresas entram por atividade e data. O mesmo avanço na grade e no BM, no mesmo dia, entra uma vez pela maior fonte. Dias diferentes são somados. Em Mostrar por empresa, confira a contribuição de cada uma. Atividades sem datas e quantidades acima do catálogo são sinalizadas para conferência; os cadastros originais não são alterados.', alvo: '#ganGrafico', aba: 'gantt', novo: '2026-12-14' },
      { t: 'No Gantt, a barra cinza e o marcador de fim respeitam a data final cadastrada ou importada de cada atividade. A data calculada pela meta diária só é usada quando não existe fim informado. As atividades de fechamento lateral mantêm datas próprias. A linha pontilhada é uma projeção pelo ritmo atual e pode passar do fim planejado.', alvo: '#ganGrafico', aba: 'gantt', novo: '2026-12-14' },
      { t: 'Em "Avanço físico" veja o percentual executado por contrato e por empresa.', alvo: '#avancoResumo' },
      {t:'Na G200, a programação de Portaria, Eclusa, Vestiários e Refeitório mostra marcos por local e datas condicionadas à liberação. No Vestiário, vigas em 09–13/01, terças em 13–17/01, contraventamento/checklist em 18–25/01 e cobertura em 26/01–04/02/2027, preservando as durações confirmadas. O recesso da cobertura vai de 20/12/2026 a 05/01/2027. Os marcos não duplicam quantidades nem alteram o avanço realizado. Use Alterar datas para registrar uma nova definição.',alvo:'#ganProgramacaoResumo',aba:'gantt',novo:'2026-12-14'},
      { t: 'No "Cronograma (Gantt)" mude o zoom e a frente (galpão, anexos). As barras mostram previsto e realizado.', alvo: '#segGanZoom', aba: 'gantt' },
      { t: '"Importar cronograma" lê um PDF, planilha ou MS Project (salvo em XML) e pede para você ligar cada atividade do arquivo às atividades do sistema antes de salvar.', alvo: '#btnGanImportar', aba: 'gantt' },
      { t: 'Obra nova começa com o Gantt vazio: importe o cronograma da obra. As linhas fixas da G200 só aparecem na G200.' },
      { t: 'O "Dashboard cliente" compara previsto × realizado por serviço, com curva S. O contrato de cada linha pode ser ajustado na própria tabela.', alvo: '#gCurvaS', aba: 'cliente' },
    ] },

  { id: 'metas', mod: 'prod', aba: 'metas', titulo: 'Metas e tendências',
    resumo: 'Metas semanais por serviço e os gráficos de tendência.',
    passos: [
      { t: 'Em "Metas" navegue pelas semanas e ajuste a meta por dia de cada serviço. "Propagar" repete a meta para as semanas seguintes.', alvo: '#tabMetas' },
      { t: 'Clique em Salvar para gravar as metas.', alvo: '#btnSalvarMetas' },
      { t: 'Em "Tendências" escolha o serviço e compare atingimento, produção e comparativo entre empresas.', alvo: '#selServ', aba: 'tendencia' },
    ] },

  { id: 'm3dver', mod: 'm3d', aba: 'm3d', titulo: 'Modelo 3D: ver a obra e o que as cores mostram', novo: '2026-11-17',
    resumo: 'O modelo 3D da obra, peça por peça. As cores mostram o que já foi montado, o que está no canteiro e o que está atrasado.',
    quem: 'Todos', quando: 'Para saber, de um jeito visual, como a montagem está hoje.',
    passos: [
      { t: 'Mouse: botão esquerdo arrastando gira o modelo; apertar a roda (ou o botão direito) e arrastar move a vista; girar a roda aproxima ou afasta no ponto do cursor.', aba: 'm3d', novo: '2026-11-23' },
      { t: 'Abra Produção › Modelo 3D (4D). O modelo abre já com as cores da situação de hoje.', alvo: '#m3dCorpo' },
      { t: 'Para girar, arraste com o mouse; a roda aproxima; o botão direito desloca. No celular, use um dedo para girar e dois para aproximar.', alvo: '#m3dCanvas' },
      { t: '"Situação real" pinta cada peça: cinza = na fábrica, amarelo = solicitada (está numa solicitação de material ROT-SOL e ainda não saiu da fábrica), azul claro = a caminho, azul = na obra (no canteiro), verde claro = içada, verde escuro = torqueada (montada), vermelho = atrasada. Clique numa peça amarela para ver o código da solicitação.', alvo: '#m3dCores', novo: '2026-12-03' },
      { t: '"Planejado (4D)" mostra os prazos das frentes de montagem; a linha do tempo embaixo deixa ver a obra em qualquer data ("Simular" passa os dias sozinho).' },
      { t: 'Os 4 cartões acima do modelo resumem: quanto foi montado até a data, quantas peças estão prontas para içar, a próxima frente e quantas frentes estão atrasadas. Clicar no cartão seleciona as peças no modelo.' },
      { t: 'Os eixos do projeto (01…20 e A…H) aparecem em volta do modelo para você se localizar. Liga/desliga no botão "…".' },
      { t: 'Clique numa peça: o painel da direita mostra a marca, o peso, o eixo, a frente, o prazo e a situação dela.' },
    ],
    dica: 'O que é apontado na aba Apontar montagem aparece sozinho no 3D como montado. Não precisa apontar duas vezes.' },

  { id: 'm3dapontar', mod: 'm3d', aba: 'm3d', titulo: 'Modelo 3D: marcar no canteiro, içadas e torqueadas', novo: '2026-11-17',
    resumo: 'Marcar no próprio 3D as peças que foram içadas e torqueadas. Funciona para uma peça ou para centenas de uma vez.',
    quem: 'Encarregado e equipe de campo', quando: 'No fim do dia (ou na hora), depois de içar ou torquear.',
    passos: [
      { t: 'Use os Filtros da direita para achar as peças: por situação, etapa de montagem ou eixo. Tocar num filtro isola as peças; tocar de novo solta.', alvo: '#m3dChipsBox' },
      { t: '"selecionar estas" seleciona todas as peças filtradas (por exemplo, o eixo 13 inteiro). Também dá para clicar numa peça ou usar Shift + arrastar para fazer uma caixa.' },
      { t: 'Peça cinza (na fábrica) que já chegou na obra: selecione e clique em "Chegou: no canteiro". Ela fica amarela, pronta para içar. No modo canteiro o botão é "No canteiro".' },
      { t: 'No painel da peça, confira a data e clique em "Marcar como içada". Depois do torque, clique em "Marcar como torqueada".' },
      { t: 'Errou? Clique em "← Voltar para a etapa anterior": torqueada volta para içada, içada volta para no canteiro (ou fábrica) e no canteiro volta para fábrica. Vale para várias peças de uma vez. Dia com RDO validado não aceita mudança.' },
    ],
    dica: 'Torque marcado sem içamento registra o içamento no mesmo dia, automaticamente.' },

  { id: 'm3dcanteiro', mod: 'm3d', aba: 'm3d', titulo: 'Modo canteiro (tablet e celular, até sem internet)', novo: '2026-11-17',
    resumo: 'Uma tela simples, com botões grandes, para apontar no canteiro. Funciona mesmo sem sinal de internet.',
    quem: 'Equipe de campo', quando: 'No canteiro, com tablet ou celular.',
    passos: [
      { t: 'Com internet (no escritório), abra o Modelo 3D e clique em "Modo canteiro".', alvo: '#m3dBtnCanteiro' },
      { t: 'Ainda com internet, clique em "Baixar para o canteiro": o aparelho guarda a tela e o modelo.' },
      { t: 'No canteiro, abra o mesmo endereço. Selecione as peças e use os botões grandes "Içada" e "Torqueada".' },
      { t: 'Sem sinal, o apontamento fica guardado no aparelho ("Sem sinal · N guardados"). Quando a internet volta, ele é enviado sozinho.' },
    ],
    dica: 'Não limpe os dados do navegador antes de enviar: o que está guardado no aparelho seria perdido.' },

  { id: 'm3denviar', mod: 'm3d', aba: 'm3d', titulo: 'Obra nova: enviar o IFC e criar as frentes', novo: '2026-11-17',
    resumo: 'Para ter o 3D numa obra nova basta enviar o arquivo IFC uma vez. Ele vira o modelo 3D, as frentes de montagem e também fica nos Documentos da obra.',
    quem: 'Administrador da obra / planejamento', quando: 'No início da obra, ou quando sair uma revisão do modelo.',
    passos: [
      { t: 'Em Modelo 3D clique em "Enviar IFC" e escolha o arquivo exportado do Tekla ou do Trimble Connect (até 500 MB).', alvo: '#m3dEnviar' },
      { t: 'Em poucos segundos aparecem o número de peças, as toneladas, as etapas e os eixos. Mantenha a aba aberta: modelos grandes levam 1 a 2 minutos na primeira vez.' },
      { t: 'Ao abrir, o sistema cria uma frente de montagem para cada etapa do IFC e tenta trazer as datas do cronograma. Confira e ajuste as datas de cada frente.' },
      { t: 'Os outros usuários abrem o modelo já pronto, em segundos.' },
      { t: 'Quer só experimentar? Abra a "Obra de demonstração" na Central de obras: ela tem um galpão completo com dados fictícios e um tour guiado.' },
    ],
    dica: 'O IFC enviado em Documentos da obra também vira o modelo 3D: não precisa enviar duas vezes.' },


  { id:'relsup',mod:'sup',aba:'estmat',titulo:'Relatório geral de Suprimentos',novo:'2026-12-07',
    resumo:'Sete tópicos para conferir remessas, materiais e frentes de montagem.',
    quem:'Suprimentos, planejamento e gestão',quando:'Na conferência dos recebimentos e na programação de montagem.',
    passos:[
      {t:'Clique em Relatório geral. Escolha os tópicos, os locais e o tipo de material.',alvo:'[data-rel-suprim="geral"]'},
      {t:'Planejados tem apenas Geral, Por local e Todos os fixadores. O saldo disponível dos fixadores é recebido menos utilizado.'},
      {t:'Acuracidade mostra os indicadores e somente os itens com divergência para conferir. Maior uso traz cinco materiais, cinco fixadores e as empresas que mais retiraram.'},
      {t:'Capacidade separa Pré-montagem e Montagem em Eclusa, Portaria e Galpão principal. Usa peças do IFC, remessas e apontamentos reais; joists sem conjunto próprio no IFC usam a quantidade do catálogo/produção, com faróis nas frentes com falta de material.'},
      {t:'A imagem do IFC mostra o modelo completo: azul no canteiro, verde içado/torqueado e cinza sem chegada. Sem local ou composição vinculada, a capacidade fica pendente; esses itens não entram na capacidade confirmada.'},
      {t:'As capacidades de locais diferentes usam o mesmo estoque. Compare as alternativas; não some as quantidades. O histórico antigo identifica a empresa que retirou, sem registrar a pessoa.'}
    ] },

  { id: 'estmat', mod: 'sup', aba: 'estmat', titulo: 'Materiais',
    resumo: 'O cadastro de tudo o que a obra compra: cada item tem uma TAG, local, quantidade planejada e situação.',
    passos: [
      { t: 'Use os filtros (local, tipo, etapa, situação) e a busca para achar o item.', alvo: '#estMatFiltro' },
      { t: 'Clique na TAG para editar o item num pop-up. Itens de fixador (parafuso, porca, arruela) também aparecem em Consumo físico e Inventário.', alvo: '#tabEstMat' },
      { t: 'Marque várias linhas para mudar o local, mudar o tipo ou excluir de uma vez. Itens com recebimento ou consumo só são excluídos se você marcar a opção de forçar.' },
    ] },

  { id: 'estrem', mod: 'sup', aba: 'estrem', titulo: 'Remessas de carga e de fixador', novo: '2026-12-14',
    resumo: 'O que chegou na obra, remessa a remessa. Carga (estrutura) e fixador ficam em telas separadas.',
    passos: [
      { t: 'Alterne entre "Remessas de carga" e "Remessas de fixador".', alvo: '#segRemTipo' },
      { t: '"+ Remessa" cria uma coluna nova no tipo certo; digite a quantidade recebida em cada item.', alvo: '#btnNovaRemessaCarga' },
      { t: 'Para retirar um item de uma remessa existente, clique em Editar remessa, informe quantidade 0 na TAG e salve. O item sai apenas daquela remessa, mantendo o cadastro e os recebimentos das demais remessas. Totais recebidos e saldos são recalculados; novas remessas e consumo exigem quantidades positivas.', alvo: '#tabEstRem', novo: '2026-12-14' },
      { t: 'Os totais por TAG alimentam o Materiais e os alertas de falta.', alvo: '#tabEstRem' },
      { t: 'Para ver as remessas de vários itens juntos, marque a caixa ao lado de cada TAG (a caixa do cabeçalho marca todos os que aparecem na lista). Aparece a faixa "itens selecionados"; clique em "Relatório de remessas dos selecionados". O relatório mostra, para cada item, quanto veio em cada remessa, as datas (prevista, nota fiscal e chegada) e o saldo a receber.', alvo: '#tabEstRem', novo: '2026-12-21' },
    ] },

  { id: 'estcons', mod: 'sup', aba: 'estcons', titulo: 'Consumo físico',
    resumo: 'O consumo semanal de material por empresa (EJ e CMM), item a item.',
    passos: [
      { t: '"+ Registrar consumo" cria a semana. O período (de/até) é obrigatório — o relatório de suprimentos usa essa data.', alvo: '#btnNovoConsumo' },
      { t: 'Edite qualquer célula direto na tabela: clique, digite e Enter. Vazio limpa o valor.', alvo: '#estConsFiltro' },
      { t: '"✎ Editar coluna" no cabeçalho da semana renomeia, ajusta vários itens de uma vez ou exclui a semana.' },
      { t: '"Relatório de consumo" escolhe empresa, semanas e itens e gera o PDF.', alvo: '#btnRelConsumo' },
    ] },

  { id: 'baixa', mod: 'sup', aba: 'estsis', titulo: 'Inventário e baixa automática',
    resumo: 'O sistema calcula o consumo "virtual" a partir da produção e dos apontamentos e compara com o físico.',
    passos: [
      { t: 'O Inventário mostra o saldo por TAG (planejado, chegou, consumo).', alvo: '#tabEstInv', aba: 'estinv' },
      { t: '"Consumo Joists" acompanha o consumo de joists pelo que foi montado.', alvo: '#tabEstCrit', aba: 'estcrit' },
      { t: '"Baixa automática" lista os eventos de baixa gerados pelo IFC e pelos apontamentos.', alvo: '#tabEstEventos' },
    ],
    dica: 'Apontar uma viga ou joist já baixa os parafusos, porcas e arruelas do kit dela.' },

  { id: 'vinculos', mod: 'sup', aba: 'estvinc', titulo: 'Vínculos e Pronto para iniciar',
    resumo: 'Liga cada material à atividade que o consome e mostra se há material para começar cada atividade.',
    passos: [
      { t: 'Em "Vínculos" cada grupo (produto + local) recebe uma atividade do catálogo do BM. O sistema sugere; você confirma, corrige ou ignora.', alvo: '#vcCorpo' },
      { t: 'Cada confirmação registra quem confirmou e quando. Há botão para confirmar todas as sugestões de confiança alta.' },
      { t: '"Pronto para iniciar" mostra, por atividade, o material pronto, o que limita o início e o status (pronto, parcial, falta material).', alvo: '#vpCorpo', aba: 'estpronto' },
      { t: 'Peça do projeto que não está cadastrada: em Vínculos › "Regras e fixadores", no quadro "Auditoria do IFC × cadastro de Materiais", clique em "Auditar os modelos IFC agora". O sistema lê todos os modelos IFC enviados no Modelo 3D e lista as marcas de estrutura metálica (ex.: VESQ01) que ainda não existem em Materiais, com a quantidade encontrada no modelo, o perfil, a fase e o peso. Concreto armado, pré-moldado, grout e peças que não são metálicas ficam de fora. Marque as TAGs e clique em "Cadastrar N TAG(s) com a quantidade do IFC": elas entram em Materiais e Remessas com o planejado igual ao que foi encontrado.', aba: 'estvinc', novo: '2026-12-29' },
    ] },

  { id: 'remoe', mod: 'sup', aba: 'estoe', titulo: 'Remessas em aberto (Ordem de Embarque)', novo: '2026-12-21',
    quem: 'Suprimentos e quem acompanha a chegada de material (Marcos e Felipe recebem o alerta).',
    quando: 'Sempre que a fábrica abrir uma Ordem de Embarque nova no Redmine.',
    resumo: 'Lista das tarefas abertas no projeto ORDEM DE EMBARQUE - 198 do Redmine, cada uma com o PDF da remessa.',
    passos: [
      { t: 'O sistema confere o Redmine sozinho a cada 2 minutos. Quando uma Ordem de Embarque nova é aberta, aparece um alerta amarelo no topo de "Tarefas a fazer", com o número da tarefa, a remessa, quem abriu e o PDF.', alvo: '.rao-alerta' },
      { t: 'Clique no nome do PDF para ver o documento dentro do sistema. Na janela: "Baixar PDF", "Abrir em nova aba" (melhor no celular) e "Marcar como vista".' },
      { t: '"Marcar como vista" tira o alerta só para você. A remessa continua na lista enquanto a tarefa estiver aberta no Redmine.' },
      { t: 'Em Suprimentos › Remessas em aberto fica a lista completa: tarefa (link para o Redmine), remessa, quando e por quem foi aberta, situação e os PDFs. A linha amarela com NOVA é a que você ainda não viu. "Atualizar agora" lê o Redmine na hora.', alvo: '[data-aba="estoe"]' },
      { t: 'O administrador da obra escolhe, em "Configurar", o nome do projeto do Redmine e quem recebe o alerta.' },
    ] },
  { id: 'solicitacao', mod: 'sup', aba: 'estsol', titulo: 'Solicitação de material (Redmine)', novo: '2026-12-04',
    quem: 'Suprimentos e planejamento (a conta conectada ao Redmine faz o envio)', quando: 'Sempre que for pedir material à fábrica',
    resumo: 'Monta o pedido de material com itens do cadastro e do IFC ou com o que falta numa área do 3D, e registra no Redmine.',
    passos: [
      { t: 'Na lista de itens para adicionar, RECEBIDO mostra o que chegou à obra e PENDENTE mostra a quantidade planejada ainda não recebida.', novo: '2026-12-15' },
      { t: 'Para corrigir uma solicitação ENVIADA, use Editar na lista. O código e a tarefa do Redmine permanecem os mesmos. Altere os dados, finalize o novo PDF e clique em Reenviar na mesma tarefa. O Redmine recebe a revisão, com os itens e o PDF atualizado no histórico, sem mudar projeto, responsável, situação ou prazo da tarefa. Não cria outra tarefa.', alvo: '[data-sol="revisar"]', novo: '2026-12-07' },
      { t: 'Histórico mostra Original, RV-01, RV-02 e as revisões seguintes, quem enviou, quando e o PDF de cada uma. Repetir uma tentativa que falhou não avança a numeração. Se o Redmine aceitar o reenvio mas a conexão cair, use Conferir reenvio: ele consulta a mesma tarefa e confirma a revisão sem duplicá-la.', alvo: '[data-sol="historico"]', novo: '2026-12-07' },
      { t: 'Use “+ Item avulso” para cadastrar um item de uso recorrente no canteiro. Informe nome, unidade (L, kg, UND, PCT, caixa ou outra), quantidade e local. “Salvar e adicionar ao pedido” guarda o cadastro e inclui a linha na solicitação.', alvo: '[data-sol="manual"]', novo: '2026-12-07' },
      { t: 'A subaba “Itens para solicitar” mantém os itens de canteiro salvos nesta obra, inclusive depois de fechar o navegador ou excluir um pedido. Digite a quantidade e clique em Adicionar para reutilizar; “Editar item” altera o cadastro para pedidos futuros.', alvo: '[data-sol-sub="avulsos"]', novo: '2026-12-07' },
      { t: 'O catálogo abre com todos os materiais. Busque por MAT-001, MAT001 ou pelo nome, como bobina. “Só o que falta chegar” oculta materiais sem saldo a receber; use “Limpar filtros” para consultar todos.', alvo: '#solBusca', novo: '2026-12-07' },
      { t: 'A unidade acompanha o item até o PDF e o histórico. Quantidades de unidades diferentes ficam em linhas separadas; não há conversão automática entre litros, kg e pacotes.', novo: '2026-12-07' },
      { t: 'Situações da solicitação: CRIADA (salva e ainda em edição) → FINALIZADA (só quando você aperta "Finalizar solicitação": o PDF fica registrado e a data aparece na lista; as que tinham passado pelo antigo "Criar solicitação" voltaram a CRIADA) → ENVIADA (virou tarefa no Redmine) · CANCELADA. Só a FINALIZADA pode ser enviada ao Redmine.', alvo: '#solCorpo', novo: '2026-12-04' },
      { t: 'Solicitação CRIADA também tem o olho liberado: ele mostra a PRÉVIA do PDF, gerada na hora, com o alerta em vermelho "Solicitação CRIADA - pendente de finalização" no topo, a marca d\'água em todas as páginas e o aviso no rodapé. A prévia pode ser baixada, mas não fica registrada e não vai ao Redmine nem por e-mail. Dentro da edição, o botão "Ver prévia do PDF" faz o mesmo com o que acabou de ser digitado. Para valer como documento, aperte "Finalizar".', alvo: '#solCorpo', novo: '2026-12-04' },
      { t: 'Na lista de solicitações, ao lado do olho e do Editar, fica o botão "Enviar Redmine": ele só funciona quando a solicitação está FINALIZADA. Se estiver CRIADA, abra em Editar e aperte "Finalizar solicitação" antes.', alvo: '#solCorpo', novo: '2026-12-04' },
      { t: 'Qualquer pessoa da equipe com edição em Suprimentos pode editar, finalizar e enviar uma solicitação, mesmo que outra pessoa tenha criado. Na lista, a solicitação CRIADA tem o botão "Finalizar": ele abre a versão mais recente e já finaliza. A lista mostra quem finalizou e quando ("por Marcos em 04/12 10:30"). Se a finalização não der certo, o motivo fica escrito em vermelho no topo da solicitação.', alvo: '[data-sol="finalizar-lista"]', novo: '2026-12-04' },
      { t: 'Para mexer numa solicitação FINALIZADA, use o ícone de retorno ↶ (na lista ou dentro da solicitação; ao passar o mouse aparece "Voltar para CRIADA"; clique duas vezes para confirmar). Ela volta a ficar em edição, o PDF registrado deixa de valer e, depois de ajustar, é só apertar "Finalizar" de novo. A ENVIADA também pode ser revisada: clique em Editar na lista, ajuste e finalize; depois use Reenviar na mesma tarefa. O histórico preserva cada PDF enviado. O original mantém CÓDIGO.pdf; os PDFs revisados usam CÓDIGO-RV-01.pdf, RV-02, RV-03 e assim por diante, com a mesma identificação no cabeçalho, rodapé, download, e-mail e Redmine.', alvo: '[data-sol="reabrir"]', novo: '2026-12-04' },
      { t: '"Cancelar" (na lista) pede o motivo. Solicitação CRIADA ou FINALIZADA que nunca foi enviada só passa a CANCELADA. Se já tem uma tarefa, inclusive durante uma revisão: o sistema cria uma NOVA tarefa no Redmine, no mesmo projeto, tipo, prioridade e responsável do envio, pedindo o CANCELAMENTO do pedido, com o PDF anexo e a referência à tarefa original (também deixa uma nota nela). O link "Cancelamento #N" aparece na lista. A cancelada sai do "Já solicitado" e as peças dela deixam de ficar amarelas no 3D.', alvo: '#solCorpo', novo: '2026-12-04' },
      { t: 'Abra Suprimentos › Solicitação e aperte "+ Nova solicitação". Dê um título e, se quiser, a data em que o material precisa estar na obra e o local de entrega.', alvo: '#solCorpo' },
      { t: 'Em "Adicionar itens" aparecem todos os itens do cadastro de Materiais e as marcas do IFC que não estão no cadastro, com planejado, chegou e falta. Escolha a quantidade e aperte "+ Adicionar".', alvo: '#solCorpo' },
      { t: 'Por mapeamento: aperte "Adicionar por mapeamento (3D)", selecione a área no Modelo 3D (Shift + arrastar, ou Filtros › eixo/etapa › "selecionar estas") e aperte "Adicionar à solicitação". Entram as peças cinzas e as vermelhas atrasadas que ainda estão fora da obra, agrupadas por TAG, com nome, peso e quantidade. Peças a caminho, já recebidas no canteiro, içadas ou torqueadas ficam fora, mesmo dentro da área. A indicação vermelha de atraso não autoriza pedir novamente uma peça que já chegou: o sistema confere também as remessas e os apontamentos atuais. Cada peça montável é contada uma vez; seus componentes não aumentam a quantidade.', aba: 'm3d', alvo: '#m3dSelBox' },
      { t: 'Ao adicionar pelo 3D, o sistema confere novamente as remessas e os apontamentos atuais. Sem confirmação dos dados, nada é adicionado. Abra um IFC por vez para fazer essa conferência.', aba: 'm3d', alvo: '#m3dSelBox', novo: '2026-12-03' },
      { t: 'Ao adicionar pelo 3D, o sistema também tira uma foto da área: a vista 3D (na direção em que você está olhando) e a vista de cima com os eixos e as TAGs. Todo o modelo sai pintado pela situação atual: amarelo = solicitadas nesta seleção; azul = já na obra (no canteiro); verde = içadas ou torqueadas; vermelho = atrasadas e ainda fora da obra; cinza = na fábrica, a caminho ou sem dado. Fora da área selecionada as cores saem mais claras. A foto aparece em "Mapas 3D da seleção" e entra no PDF ao criar a solicitação, uma página por mapa (até 6), com a legenda das cores, quantas peças de cada cor há na área e as TAGs solicitadas e as que já estão na obra. As peças pedidas ficam amarelas no Modelo 3D, ligadas ao código da solicitação (ROT-SOL), e não entram de novo num novo mapeamento. Se o mapa for tirado ou o rascunho excluído, elas voltam à cor da carga. Para tirar um mapa, aperte "Tirar este mapa" duas vezes.', alvo: '#solCorpo', novo: '2026-12-03' },
      { t: 'Para fixadores, aperte "+ Solicitação de fixadores". Escolha os itens no catálogo e informe quanto precisa. Pode incluir item avulso, editar e remover linhas. A tabela mostra TAG, nome, planejado, recebido, utilizado, saldo e saldo disponível, lidos de Suprimentos: saldo = planejado − recebido (negativo = chegou acima do planejado) e saldo disponível = recebido − utilizado (utilizado = consumo físico lançado ou, sem ele, a baixa automática pela produção). O PDF usa as mesmas colunas e mantém o fluxo de Criada e Enviada, com e-mail e Redmine.', alvo: '[data-sol="fixadores-nova"]', novo: '2026-12-03' },
      { t: '"Finalizar solicitação" (antes chamado "Criar solicitação"), ao lado de "Enviar ao Redmine", atualiza a posição de materiais e registra o PDF em paisagem no padrão da biblioteca, com itens, quantidades, pesos, prazo e solicitante. O relatório de materiais separa recebido na obra, falta chegar, este pedido e histórico; não mostra saldo disponível. O relatório de fixadores mostra planejado, recebido, utilizado, saldo (planejado − recebido), saldo disponível (recebido − utilizado) e a quantidade solicitada. O histórico pode conter material já recebido: não é abatido da falta chegar. A solicitação muda para FINALIZADA e volta à lista. Use o botão Editar para alterar; a alteração volta a CRIADA e precisa ser finalizada novamente.', alvo: '[data-sol="criar"]', novo: '2026-12-03' },
      { t: 'A solicitação é salva sozinha como CRIADA e ganha o código ROT-SOL-…. Dá para mudar quantidade, peso e observação, tirar itens e acrescentar mais; depois do envio, use Editar para abrir uma revisão.', alvo: '#solCorpo' },
      { t: 'Toda nova solicitação usa o layout atual do PDF por padrão ao clicar em Finalizar solicitação, sem uma etapa ou botão de atualização. Na lista, o ícone de olho abre o PDF registrado. Nessa janela, Baixar PDF salva o arquivo com o código de registro (ex.: ROT-SOL-202601.pdf), inclusive ao usar o download do visualizador, e Abrir envio por e-mail permite informar destinatários e enviar o documento em anexo, mantendo a situação. "Enviar ao Redmine" (só para a FINALIZADA) anexa o mesmo PDF à tarefa no projeto escolhido e muda a situação para ENVIADA. Se os dados mudarem durante a geração, o sistema pede uma nova conferência antes de enviar. A solicitação vai para "Solicitações registradas", com o número da tarefa e o link.', alvo: '#solCorpo' },
      { t: 'Antes do envio, use Configurar envio ao Redmine no cabeçalho. Escolha projeto e subprojeto, tipo, situação, prioridade, responsável, prazo padrão e modelos de título e descrição. O responsável precisa pertencer ao destino escolhido. A data necessária da solicitação prevalece sobre o prazo padrão. A configuração de solicitações vale para materiais e fixadores e é separada da configuração do RDO. Na confirmação de envio, confira o caminho completo do destino e o responsável; Alterar configuração permite revisá-los. Salvar a configuração não envia uma tarefa.', alvo: '[data-sol="redmine-config"]' },
      { t: 'Quem edita Suprimentos finaliza, envia e cancela. O envio usa a conexão própria (Configurações › Conexão com o Redmine) ou, sem ela, a conta do sistema liberada para a obra; a tarefa registra quem enviou. Quem só consulta não vê esses botões.', novo: '2026-12-04' },
    ] },

  { id: 'equip', mod: 'fin', aba: 'equip', titulo: 'Equipamentos e combustível',
    resumo: 'Cadastro de equipamentos (mensais e diários), uso diário e abastecimento.',
    passos: [
      { t: 'Enviar ao Redmine: primeiro escolha o período do relatório e os filtros na janela e clique em Continuar para o Redmine. Depois confira o período e o destino na tela de envio: use o destino salvo, configure o envio ou defina só desta vez. O PDF será gerado com o período escolhido e anexado ao confirmar o envio. Cancelar a escolha do período ou a tela de envio não envia uma tarefa.', alvo: '[data-rr-envio="rel_equip"]', novo: '2026-12-07' },
      { t: '"Enviar ao Redmine" (ao lado do botão de relatório) manda o relatório desta aba ao Redmine. Na engrenagem ⚙: "Configurar envio automático" salva o destino (projeto, responsável, prazo, título) e ele pode ser usado depois de escolher o período e confirmar o envio; "Definir o envio agora" escolhe o destino só daquela vez; "Desligar envio automático" volta a perguntar. Se o relatório pede período ou tipo, a janela de sempre abre e, ao gerar, o PDF vai direto ao Redmine (com o link da tarefa).', alvo: '[data-rr-envio="rel_equip"]', aba: 'equip', novo: '2026-12-04' },
      { t: 'Os cartões resumem custo, dias de uso e combustível do período.', alvo: '#eqTiles' },
      { t: 'Filtre por empresa, equipamento ou tipo de uso.', alvo: '#eqFiltros' },
      { t: '"Relatório de equipamentos" permite escolher só abastecimento, só equipamento ou os dois.', alvo: '#btnRelEquip' },
      { t: 'O relatório de equipamentos abre com um painel de máquinas: máquinas usadas, ocupação, litros por dia de uso, gasto por máquina e por empresa e a evolução semanal do gasto.', alvo: '#btnRelEquip', novo: '2026-11-23' },
      { t: 'No cadastro, "Editar" de cada equipamento permite anexar ART, laudo, plano de manutenção e plano de rigging, com validade. As etiquetas ficam verdes (em dia), amarelas (vence em 30 dias) ou vermelhas (vencido).' },
      { t: 'Para dividir o custo de um uso ou abastecimento entre duas empresas, escolha na Empresa "EJ/CMM" ou "CMM/GLOBO AÇOS": o valor e os litros vão metade para cada uma, no relatório e no desconto do BM.', aba: 'equip', novo: '2026-12-02' },
    ],
    dica: 'Equipamento mensal com responsável aparece como "locação mensal" no BM; o uso diário dele não é cobrado em duplicidade.' },

  { id: 'bm', mod: 'fin', aba: 'bm', titulo: 'Medição (BM)', novo: '2026-12-22',
    resumo: 'O boletim de medição de cada empresa: catálogo de atividades, quantidades, valores e descontos.',
    passos: [
      { t: 'Transferência para a ESTRUTURA MONTAGENS: ela numera os itens de outro jeito (a Portaria é o item 3.3.2 dela). As atividades que ela recebe entram no item dela ligado ao mesmo serviço da obra, como EXECUÇÃO (selo azul "execução"), separadas da fiscalização e no preço de quem cedeu. A execução é lançada em Lançamentos como em qualquer montadora e esse lançamento também move o avanço da fiscalização.' },
      { t: 'Para mudar a quantidade ou o valor do que foi transferido: Medição (BM) › Catálogo de atividades, quadro "Transferências de saldo" › "Ajustar quantidade e valores". Escolha definir, adicionar ou deduzir, informe o motivo e confirme. Muda nos catálogos das duas empresas; os BMs fechados não mudam.', alvo: '#segBmEmp' },
      { t: 'ESTRUTURA MONTAGENS faz a fiscalização e o apoio técnico à montagem. Ela não lança produção: em Medição (BM), escolha ESTRUTURA MONTAGENS. Cada atividade é medida pelo avanço da obra: o que as montadoras já fizeram dividido pelo total delas. O % do item é a soma de peso × avanço, e o valor medido é esse % × o valor do item.', alvo: '#segBmEmp', novo: '2026-12-18' },
      { t: 'No Boletim da ESTRUTURA MONTAGENS, o quadro Fórmula de medição mostra, em cada atividade, de onde vem o avanço (código das atividades de montagem), quanto já foi feito na obra e quanto isso dá em reais. O BM1 (03/09), o BM2 (05/10) e o BM3 (05/11/2026) já vêm fechados, iguais à planilha: R$ 95.762,44, R$ 76.469,99 e R$ 99.421,79. O contrato já tem o aditivo da Área de Vivência (R$ 957.977,90). O acumulado e o saldo aparecem no Boletim. Se a medição do BM em aberto ficar negativa, faltam lançamentos das montadoras. O quadro também sai no BM baixado.', alvo: '#bmCorpo', novo: '2026-12-18' },
      { t: 'Para registrar quem entra ou sai da ESTRUTURA MONTAGENS: em Gestão › Pessoal › Colaboradores (ou no SESMT), cadastre a pessoa com a empresa ESTRUTURA MONTAGENS e a data de admissão. Na saída, mude o status e informe a data de desligamento. O efetivo do dia vai em Pessoal › Efetivo diário. Ela também aparece em Consumo (uso de equipamentos) e em Suprimentos › Consumo físico (retiradas de material).', novo: '2026-12-18' },
      { t: 'Administrador da obra: em Períodos e deduções › Descontos e aditivos, clique em Ajustar na transferência. Saldo entre empresas permite definir, adicionar ou deduzir quantidade e valor cedido/recebido nos catálogos. Crédito ou desconto no BM gera um lançamento financeiro separado, por quantidade × valor unitário, na empresa e no BM em aberto escolhidos. Informe o motivo, confira a prévia e confirme. Cancelar não grava; BMs fechados são preservados.', alvo: '[data-bm-transf-editar]', novo: '2026-12-11' },
      { t: 'Em Descontos e valor a faturar, confira cada equipamento: a linha mostra locação mensal ou dias de uso, combustível e o valor correspondente. A soma Total de equipamentos e abastecimento aparece em negrito. O detalhamento é o mesmo usado no PDF. Em BM fechado, o total continua sendo o registrado no fechamento; diferenças nos lançamentos atuais aparecem em Ajuste do fechamento.', alvo: '#bmCorpo', novo: '2026-12-07' },
      { t: 'O cartão Contrato total aparece no início do Catálogo de atividades e do Boletim. Mostra o contrato da empresa selecionada, com centavos. No Catálogo, soma o valor de cada item uma vez. No Boletim fechado, mostra o contrato registrado naquele fechamento; os valores históricos continuam preservados.', alvo: '[data-bm-contrato-total]', novo: '2026-12-07' },
      { t: 'Mês de referência: equipamentos, combustível, locação mensal, alimentação e descontos lançados sem número de BM contam só do dia 01 ao último dia do mês de referência do BM. Exemplo: BM de novembro fechado em 05/12 desconta só de 01/11 a 30/11; a produção (lançamentos) pode ir até 05/12. O BM seguinte começa no dia depois do corte (06/12) e desconta dezembro inteiro. O mês aparece no Boletim e em Períodos e deduções; ao fechar o BM você confirma ou troca o mês.', alvo: '[data-bm-fechar]', aba: 'bm', novo: '2026-12-04' },
      { t: '"Enviar ao Redmine" (ao lado do botão de relatório) manda o relatório desta aba ao Redmine. Na engrenagem ⚙: "Configurar envio automático" salva o destino (projeto, responsável, prazo, título) e, daí em diante, o botão envia com um clique, sem perguntar; "Definir o envio agora" escolhe o destino só daquela vez; "Desligar envio automático" volta a perguntar. Se o relatório pede período ou tipo, a janela de sempre abre e, ao gerar, o PDF vai direto ao Redmine (com o link da tarefa).', alvo: '[data-rr-envio="rel_bm"]', aba: 'bm', novo: '2026-12-04' },
      { t: 'Alimentação nos descontos: o BM desconta sozinho a alimentação do efetivo lançado em Gestão › Pessoal no mês de referência do BM (01 ao último dia do mês) (R$ 22,50 por pessoa de segunda a quinta e no sábado; R$ 28,40 na sexta). A GLOBO AÇOS não tem esse desconto. Ao fechar o BM, o valor fica congelado; BMs fechados antes desta regra continuam sem alimentação.' },
      { t: 'Transferir saldo para outra empresa (Períodos e deduções, só o administrador da obra): depois do último BM fechado, o saldo do catálogo de uma empresa (contratado menos o que foi medido até esse BM) passa para outra empresa. Marque as atividades (ou Selecionar todas) e a quantidade de cada uma: o padrão é todo o saldo, e dá para passar só uma parte. A transferência aparece em "Descontos e aditivos" das duas empresas; clique na linha para ver as atividades e os valores. Ela não desconta do BM.', alvo: '[data-bm-transf]', aba: 'bm', novo: '2026-11-27' },
      { t: 'Na empresa que recebe, a atividade IGUAL (mesmo código, ex.: 3.1.1-01, e mesma unidade) ganha a quantidade e o valor SOMADOS, no preço dela; a atividade que ela não tem entra como atividade NOVA com o mesmo código (ex.: CMM-3.3.7-01). Na empresa que cede, a quantidade e o valor saem do catálogo. Assim Lançamentos, Planejamento e Dashboard cliente contam a atividade uma vez só, e o plano que apontava para a atividade da empresa que cedeu passa para a que recebeu. O que já foi medido nos BMs não muda.', aba: 'bm', novo: '2026-12-01' },
      { t: 'No BM baixado, em "Descontos e valor a faturar", o sinal de contrato e o total de equipamentos e abastecimento aparecem em negrito; logo abaixo do total, uma sublinha por máquina (plataformas marcadas como plataforma) com os dias de uso ou a locação mensal + o abastecimento dela. No "Detalhe por máquina", cada máquina começa com o valor do equipamento no período (valor mensal ou diária do cadastro) e a tabela termina com o TOTAL GERAL.', alvo: '[data-bm-imprimir]', aba: 'bm', novo: '2026-11-28' },
      { t: 'Mesma atividade em várias empresas: atividades com o mesmo número no catálogo (ex.: EJ-3.1.2-01, CMM-3.1.2-01 e GLO-3.1.2-01) são somadas no RDO do cliente, no Dashboard cliente e no relatório geral das empresas, inclusive as cadastradas ou copiadas depois.', aba: 'bm', novo: '2026-11-24' },
      { t: 'Catálogo: "Copiar atividade de outra empresa" traz atividades que já existem no catálogo de outra empresa (mesmo item e número, com o prefixo desta). Ajuste a quantidade desta empresa. Se a atividade tem coluna de produção, a coluna é criada com a quantidade copiada: a atividade aparece em Lançamentos e no Avanço físico, e a empresa passa a aparecer no Apontar montagem (no mapa por peça, a mesma peça não é apontada duas vezes).', alvo: '[data-bm-copiar]', aba: 'bm', novo: '2026-11-23' },
      { t: 'Escolha a empresa e a sub-aba (Boletim, Catálogo de atividades…).', alvo: '#segBmEmp' },
      { t: 'O Boletim mostra o resumo do período (ganho, gasto, resultado) e a tabela por item e atividade, com "% do contrato".', alvo: '#bmCorpo' },
      { t: 'O Catálogo de atividades define quantidade, peso e valor de cada atividade. O peso é digitado de 0 a 1 (0,25 = 25%).', alvo: '#segBmSub' },
      { t: 'Obra sem catálogo? Clique em "Importar orçamento". Abre uma janela: escolha a empresa (ou cadastre uma nova com nome e sigla) e envie a planilha do orçamento (.xlsx ou .csv). Também dá para escolher uma proposta comercial aprovada.', alvo: '#btnBmImportarCat', novo: '2026-11-18' },
      { t: 'O sistema lê a planilha inteira e mostra o que encontrou: itens, atividades, quantidades, valores e datas de corte. Confira e clique em "Gerar catálogo e produção".', novo: '2026-11-18' },
      { t: 'Cada obra pode ter um modelo de BM diferente. Na etapa "Colunas" o sistema acha sozinho as colunas de descrição da atividade, peso (%) e valor; se errar, escolha a coluna certa em cada caixa. Na próxima vez ele lembra.', novo: '2026-11-21' },
      { t: 'Os BMs começam zerados: a planilha não traz datas de corte, a menos que você marque essa opção. O BM1 fica em aberto, pronto para medir.', novo: '2026-11-21' },
      { t: 'Em obra nova, as listas de empresa mostram só as empresas cadastradas nesta obra. Nomes de outras obras não aparecem.', novo: '2026-11-21' },
      { t: 'Para apagar todos os BMs de uma empresa e recomeçar do BM1, abra "Períodos e deduções" e clique em "Recomeçar no BM1" (duas vezes para confirmar). A produção lançada não é apagada.', novo: '2026-11-21' },
      { t: 'Forma de medição: em Administração › Obra escolha "Baseado em produção" (padrão, o BM soma os lançamentos) ou "BM manual". No manual, abra o item no Boletim e digite o acumulado de cada atividade.', novo: '2026-11-21' },
      { t: 'Pronto: as atividades entram no catálogo do BM e cada uma ganha uma coluna em Lançamentos. Lance a produção do dia lá e o avanço aparece sozinho na Medição.', aba: 'lanc', novo: '2026-11-18' },
      { t: 'A linha "Sinal de contrato" tem uma célula de %: digite o percentual e o desconto é recalculado. A coluna "Saldo" mostra quanto falta medir.' },
      { t: 'Depois de conferir, feche o BM (os valores ficam congelados). Se precisar corrigir, reabra e feche de novo.' },
      { t: '"Baixar BM" abre o boletim na visualização padrão, com o nome da empresa terceirizada em destaque.' },
    ] },

  { id: 'proj', mod: 'fin', aba: 'proj', titulo: 'Projeção e cronograma físico-financeiro',
    resumo: 'Simula quanto cada plano vai render em R$ e compara com o cronograma contratado.',
    passos: [
      { t: 'Na Projeção escolha o plano, a empresa e a produtividade (40% a 200%). O ritmo atual projeta o término.', alvo: '#projCorpo' },
      { t: 'O preço unitário vem do catálogo do BM; se faltar, digite na tabela.' },
      { t: 'O "Cronograma físico-financeiro" mostra previsto, realizado e projetado por semana ou mês, no geral e por empresa.', alvo: '#cffCorpo', aba: 'cff' },
      { t: 'O Cronograma físico-financeiro parte do Cronograma (Gantt). Cada atividade usa as datas do Gantt para o previsto e o valor do catálogo de atividades, o mesmo da Medição. O realizado vem da produção lançada e fecha com o valor medido de cada empresa na data de referência.', alvo: '#cffCorpo', aba: 'cff', novo: '2026-12-31' },
      { t: 'No quadro "Cumprimento do cronograma", cada atividade tem uma barra. A parte cinza é o que o Gantt previa até hoje. A parte colorida é o que foi feito: verde em dia, amarela em atenção, vermelha atrasada. Os cartões mostram concluídas, no prazo, em atenção e atrasadas, além do índice de cumprimento físico e financeiro. Em "Mostrar", veja só as atividades que pedem ação.', alvo: '#cffCumprimento', aba: 'cff', novo: '2026-12-31' },
      { t: 'Abaixo fica "Contratos por empresa": valor do contrato, quanto já foi medido e o saldo de cada empresa. A faixa amarela avisa quando há dados a corrigir; o botão leva a Planejamento › Qualidade dos dados.', aba: 'cff', novo: '2026-12-31' },
      { t: 'Os dois têm botão de relatório em PDF.' },
    ] },

  { id: 'contaspagar', mod: 'fin', aba: 'contaspagar', titulo: 'Contas a pagar',
    resumo: 'Imposto (% do valor a faturar), folha salarial dos colaboradores e outras contas da obra, mês a mês.',
    passos: [
      { t: 'Antes, cadastre o salário de cada colaborador em Gestão › Pessoal › Colaboradores: o sistema calcula encargos, provisões e o custo mensal dele na hora.', aba: 'dp' },
      { t: 'Em Financeiro › Contas a pagar clique em "+ Nova conta a pagar". Imposto: informe o percentual; ele incide sobre o valor a faturar da Medição (BM) do mês.', alvo: '#cpCorpo', aba: 'contaspagar' },
      { t: 'Folha salarial: o valor é automático (soma de todos os colaboradores ativos no mês). "Colaboradores" mostra o custo de cada um.' },
      { t: 'Outros: valor fixo, todo mês ou uma vez só. Em cada linha use "Pagar" para registrar o pagamento; a situação muda para Paga, Em aberto ou Vencida.' },
      { t: '"Parâmetros da folha" ajusta os percentuais de encargo (INSS patronal, RAT, FGTS, rotatividade…). Confirme com o contador.' },
    ] },

  { id: 'impactos', mod: 'ges', aba: 'impactos', titulo: 'Impactos', novo: '2026-12-30',
    resumo: 'Registro de tudo que atrasa ou para a obra, com responsável, tempo perdido e solução.',
    passos: [
      { t: '"Enviar ao Redmine" (ao lado do botão de relatório) manda o relatório desta aba ao Redmine. Na engrenagem ⚙: "Configurar envio automático" salva o destino (projeto, responsável, prazo, título) e, daí em diante, o botão envia com um clique, sem perguntar; "Definir o envio agora" escolhe o destino só daquela vez; "Desligar envio automático" volta a perguntar. Se o relatório pede período ou tipo, a janela de sempre abre e, ao gerar, o PDF vai direto ao Redmine (com o link da tarefa).', alvo: '[data-rr-envio="rel_impactos"]', aba: 'impactos', novo: '2026-12-04' },
      { t: '"+ Novo impacto": marque primeiro a(s) empresa(s); o serviço oferece só os serviços delas. No setor "Fornecedor" informe qual fornecedor.', alvo: '#btnNovoImp' },
      { t: 'O formulário mostra o efeito cascata nas atividades seguintes do fluxo.', alvo: '#filtroImp' },
      { t: 'Para solucionar, informe a data, "Como foi solucionado" e "Solucionado por". Reabrir apaga esses dados.' },
      { t: '"Relatório de impactos" traz o ranking por setor e por empresa, em dias úteis do período.', alvo: '#btnRelImp' },
      { t: 'Nos relatórios, cada impacto mostra a data de início, a data em que foi solucionado e o prazo que ficou (dias corridos e dias úteis). Impacto ainda aberto aparece como "Em aberto há N dias", contados até a data de referência.' },
      { t: 'O relatório completo (geral) e o da diretoria também trazem essas três colunas: na lista de ocorrências, no plano de ação e no quadro "Início, solução e prazo dos impactos".' },
    ] },

  { id: 'envios', mod: 'ges', aba: 'envios', titulo: 'Envios (e-mail e Redmine)', novo: '2026-12-30',
    quem: 'Gestão da obra e quem precisa conferir o que foi enviado ao cliente, à fábrica ou à equipe.',
    quando: 'Para saber se um e-mail ou uma tarefa do Redmine saiu, para quem foi e o que dizia.',
    resumo: 'Lista de tudo o que o sistema enviou nesta obra: e-mails (RDO, relatórios, avisos de tarefas e de qualidade) e tarefas ou respostas criadas no Redmine.',
    passos: [
      { t: 'Para não encher a caixa da gestão, ela recebe um resumo semanal executivo toda segunda-feira (o que foi feito, fechado e o que está em aberto em cada obra, e quem usou o sistema). O e-mail abre com cartões dos números principais e um quadro das obras; cada assunto vem em tabela com colunas (NCs com prazo e situação em vermelho quando vencidas, impactos com os dias em aberto, efetivo por empresa, equipamentos com custo e litros). Os envios de cada dia continuam aqui. Em Painel administrativo › Configurações › Caixa da gestão dá para ver o resumo, enviá-lo na hora ou religar a cópia de cada e-mail.', novo: '2026-12-31' },
      { t: 'A lista traz também os envios feitos antes da criação desta aba: relatórios mandados ao Redmine ou por e-mail pela visualização (ex.: relatório de impactos), RDOs e solicitações. Esses aparecem como "registro anterior"; o texto da mensagem não foi guardado, mas a tarefa do Redmine abre com as respostas.', novo: '2026-12-31' },
      { t: 'Abra Gestão › Envios (e-mail e Redmine). A lista mostra o tipo (E-mail ou Redmine), o título, a data, o número da tarefa do Redmine, quem enviou e para quem (ou a quem a tarefa foi atribuída) e se o envio deu certo.', alvo: '#envCorpo' },
      { t: 'Use os botões Todos / E-mail / Redmine, Enviados / Falhas e a busca para achar um envio. Troque o período em De e Até e clique em Atualizar.' },
      { t: 'A lista mostra 15 envios por página. Use ‹ Anterior, os números das páginas e Próxima › embaixo da tabela para ver os outros. Trocar o filtro, a busca ou o período volta para a página 1.', novo: '2026-12-30' },
      { t: 'Baixar relatório (PDF): gera o relatório dos envios com os mesmos filtros da tela (período, tipo, situação e busca): cartões, resumo por origem e a lista completa (todas as páginas). Marque "com a mensagem de cada envio" para incluir também destinatários, cópias, anexos e o texto de cada um (até os 200 mais recentes). Abre a visualização e, dali, Baixar PDF.', alvo: '#envRelPdf', novo: '2026-12-30' },
      { t: 'Clique na linha para ver o detalhe: a mensagem, a data, quem recebeu, as cópias, a cópia oculta, os anexos e para onde vão as respostas.' },
      { t: 'Numa tarefa do Redmine, o detalhe consulta o Redmine na hora e mostra a situação atual da tarefa e as respostas (notas) de cada pessoa. O número da tarefa abre o Redmine.' },
      { t: 'Cópia em Enviados do webmail: no Painel administrativo › Configurações › Cópia dos e-mails em "Enviados", marque a caixa, informe a senha da caixa da gestão (a mesma do webmail) e clique em Salvar. Depois clique em Testar: o e-mail de teste aparece em Enviados. A partir daí cada e-mail enviado pelo sistema fica também na pasta Enviados, com destinatários, cópias e anexos. E-mails de senha não são copiados.', novo: '2026-12-31' },
      { t: 'Respostas a e-mails não passam pelo sistema: chegam direto no e-mail de quem enviou. E-mails de senha e de confirmação aparecem na lista, mas sem o texto, por segurança.' },
      { t: 'Os envios ficam registrados a partir desta versão. RDO por e-mail, RDO no Redmine e solicitações já enviadas antes também aparecem, com menos detalhes. Usuário de empresa vê só o que ele mesmo enviou.' },
    ] },
  { id: 'dp', mod: 'ges', aba: 'dp', titulo: 'Efetivo (DP)', novo: '2026-12-03',
    resumo: 'Quantas pessoas trabalharam por dia, empresa e função.',
    passos: [
      { t: 'Na subaba Colaboradores, veja as fichas agrupadas por empresa, o custo mensal individual e o resumo da folha de cada empresa. O resumo considera todos os registros dos filtros atuais, além da página visível; custo mensal estimado inclui remuneração, encargos, provisões e benefícios. Valores restritos continuam protegidos. O botão × ao lado de Abrir ficha retira somente a alocação da obra, após confirmação, mantendo a ficha e os documentos no RH, em Sem obra. Não demite nem exclui o colaborador.', novo: '2026-12-14' },
      { t: 'Enviar ao Redmine: primeiro escolha o período do relatório e os filtros na janela e clique em Continuar para o Redmine. Depois confira o período e o destino na tela de envio: use o destino salvo, configure o envio ou defina só desta vez. O PDF será gerado com o período escolhido e anexado ao confirmar o envio. Cancelar a escolha do período ou a tela de envio não envia uma tarefa.', alvo: '[data-rr-envio="rel_dp"]', novo: '2026-12-07' },
      { t: '"Enviar ao Redmine" (ao lado do botão de relatório) manda o relatório desta aba ao Redmine. Na engrenagem ⚙: "Configurar envio automático" salva o destino (projeto, responsável, prazo, título) e ele pode ser usado depois de escolher o período e confirmar o envio; "Definir o envio agora" escolhe o destino só daquela vez; "Desligar envio automático" volta a perguntar. Se o relatório pede período ou tipo, a janela de sempre abre e, ao gerar, o PDF vai direto ao Redmine (com o link da tarefa).', alvo: '[data-rr-envio="rel_dp"]', aba: 'dp', novo: '2026-12-04' },
      { t: 'Escolha a empresa e lance o efetivo de cada dia na tabela.', alvo: '#segDpEmp' },
      { t: 'Empresa que ainda não está na lista: clique em "+ Adicionar nova função", em Empresa escolha "+ Nova empresa (digitar o nome)…", digite o nome e salve. A empresa ganha a própria aba aqui e o efetivo dela passa a aparecer no relatório de efetivo, no RDO e no Meu dashboard. Ela aparece na lista também nos próximos lançamentos e passa a estar disponível em Consumo (uso e abastecimento de equipamento, cartões de Equipamentos) e nos Impactos (caixas de empresa e fornecedor).', alvo: '[data-novo="dp_efetivo"]', novo: '2026-12-26' },
      { t: 'O resumo consolidado usa o PICO do período por cargo, não a soma dos dias. No relatório, os cargos ficam nas linhas e as empresas nas colunas.', alvo: '#dpResumo' },
      { t: '"Relatório de efetivo" gera o PDF.', alvo: '#btnRelDP' },
      { t: 'Alimentação: o relatório de efetivo mostra o valor da alimentação por empresa. Cada pessoa lançada no dia vale R$ 15,85 + R$ 6,65 (R$ 22,50) de segunda a quinta e no sábado, e R$ 21,75 + R$ 6,65 (R$ 28,40) na sexta. Domingo usa o valor de segunda a quinta. A GLOBO AÇOS não tem alimentação.', alvo: '#btnRelDP' },
      { t: 'O total da alimentação de cada empresa entra sozinho nos descontos da Medição (BM) do mesmo período. Não lance o almoço como desconto manual, senão ele é descontado duas vezes.' },
    ] },

  { id: 'pdf', mod: 'rel', aba: 'painel', titulo: 'Baixar relatórios em PDF',
    resumo: 'Todos os relatórios abrem primeiro numa visualização. Nada é baixado até você pedir.',
    passos: [
      { t: 'Clique no botão do relatório (por exemplo, "Relatório das empresas"). As caixas de data ao lado definem o período.', alvo: '#btnRelEmpresas' },
      { t: 'Na visualização, confira o documento. "Baixar PDF" gera o arquivo; "Imprimir" abre o diálogo do navegador; "Fechar" sai sem baixar.' },
      { t: '"Enviar ao Redmine" (na mesma visualização, em todas as abas e sub-abas que têm relatório) cria uma tarefa no Redmine com o mesmo PDF anexo. Na primeira vez, escolha o destino (projeto, subprojeto, tipo, situação, prioridade, responsável, prazo, título e descrição); fica salvo para os próximos. Você pode escrever uma observação para a tarefa. Precisa estar conectado em Configurações › Conexão com o Redmine; quem edita e não tem chave própria envia pela conta do sistema da obra (a tarefa registra quem enviou).', novo: '2026-12-04' },
      { t: '"Enviar por e-mail" (na mesma visualização): envia o relatório em PDF anexo para até 10 e-mails, com cópia, assunto e mensagem. Sai pela caixa de envio do sistema em seu nome; a resposta vai para o seu e-mail e a caixa da gestão recebe cópia oculta. Limite: 30 envios por hora.', novo: '2026-12-21' },
      { t: 'A geração do PDF pode levar alguns segundos em relatórios grandes: aguarde o aviso de conclusão.' },
      { t: 'Capa: relatório PARA O CLIENTE (RDO do cliente, registro do período do cliente, inspeção de frentes, não conformidades, impactos do cliente) sai com a sua empresa ("Gestão") e o logo do cliente. Relatório DA GESTÃO (RDO gestão, BM, produção, equipamentos, projeção, suprimentos…) sai só com a sua empresa ("Emitido por", uso interno).', novo: '2026-11-30' },
      { t: 'Para trocar os logos: Configurações › painel "Logos dos relatórios desta obra" (só o administrador da obra; também em Administração › Obra): envie o logo da própria empresa (padrão: emblema da Rótula) e o logo do cliente (ex.: LYON; sem ele vale o logo da obra). Vale para todos os relatórios da obra, na hora.', novo: '2026-11-30' },
    ],
    dica: 'Exportações em CSV (planejamento, projeção) e o backup do administrador são arquivos diretos, não relatórios.' },
];

// Quem usa e quando usar cada tela (linguagem simples, para quem é novo no sistema).
const TUT_PERFIL = {
  tela: ['Todos', 'No primeiro dia, para se localizar.'],
  tarefas: ['Todos', 'Todo dia, ao entrar: é a primeira tela.'],
  conta: ['Todos', 'No primeiro acesso (trocar a senha) e quando quiser mudar idioma ou tema.'],
  painel: ['Gestão e planejamento', 'Toda semana, para ver se a obra está no ritmo.'],
  semana: ['Encarregado e planejamento', 'No início e no fim de cada semana.'],
  lanc: ['Encarregado / apontador de produção', 'Todo dia, no fim do expediente.'],
  apont: ['Encarregado de montagem', 'Todo dia, depois da montagem.'],
  qualidade: ['Gestão (registra e valida) e empresas (respondem)', 'Sempre que um serviço estiver fora do padrão.'],
  rdo: ['Encarregado (preenche) e administrador (valida)', 'Todo dia.'],
  plan: ['Planejamento', 'Toda semana, ao planejar a semana seguinte.'],
  avanco: ['Planejamento e gestão', 'Nas reuniões de acompanhamento com o cliente.'],
  metas: ['Planejamento', 'Quando mudar a meta de um serviço.'],
  estmat: ['Suprimentos', 'Ao cadastrar ou corrigir um material.'],
  estrem: ['Suprimentos / almoxarifado', 'Sempre que chegar uma carga.'],
  estcons: ['Almoxarifado', 'Toda semana, com o consumo retirado.'],
  baixa: ['Suprimentos', 'Para conferir o saldo de material.'],
  vinculos: ['Suprimentos e planejamento', 'Antes de começar uma atividade nova.'],
  equip: ['Financeiro e encarregado', 'Todo dia (uso e abastecimento) e no fechamento do mês.'],
  bm: ['Financeiro', 'No fechamento de cada medição.'],
  proj: ['Financeiro e gestão', 'Para prever faturamento e custo.'],
  contaspagar: ['Financeiro', 'Todo mês.'],
  impactos: ['Encarregado e gestão', 'No mesmo dia em que algo atrasar ou parar o trabalho.'],
  dp: ['Encarregado / DP', 'Todo dia.'],
  pdf: ['Todos', 'Sempre que precisar de um relatório para enviar ou imprimir.'],
  inicio: ['Quem é novo no sistema', 'Antes de tudo.'],
  glossario: ['Todos', 'Quando uma palavra da tela não ficar clara.'],
  central: ['Administrador da empresa', 'Ao entrar no sistema, antes de abrir uma obra.'],
};
const TUT_DIAS_NOVO = 45;   // selo "NOVO" nos tópicos atualizados há menos de N dias

// ------------------------------------------------------------ progresso
function tutTopico(id) { return TUT_TOPICOS.find(t => t.id === id); }
function tutNPassos(t) { return Math.max(t.passos.length, 1); }   // tópico sem passos (glossário) = 1 "lido"
function tutEhNovo(t) { return t.novo && (Date.now() - new Date(t.novo + 'T12:00:00').getTime()) / 864e5 <= TUT_DIAS_NOVO; }
function tutFeitosDe(id) { return Array.isArray(TUT.feitos[id]) ? TUT.feitos[id] : []; }
function tutPassoFeito(id, i) { return tutFeitosDe(id).includes(i); }
function tutEstado(t) {
  const n = tutFeitosDe(t.id).filter(i => i < tutNPassos(t)).length;
  return n >= tutNPassos(t) ? 'ok' : n > 0 ? 'meio' : 'zero';
}
function tutTotais() {
  let n = 0, m = 0;
  TUT_TOPICOS.forEach(t => { m += tutNPassos(t); n += tutFeitosDe(t.id).filter(i => i < tutNPassos(t)).length; });
  return { n, m, pct: m ? Math.round(n / m * 100) : 0 };
}
function tutMarcar(id, i, valor) {
  const t = tutTopico(id);
  const s = new Set(tutFeitosDe(id));
  if (valor) s.add(i); else s.delete(i);
  const lista = [...s].filter(k => k < tutNPassos(t)).sort((a, b) => a - b);
  if (lista.length) TUT.feitos[id] = lista; else delete TUT.feitos[id];
  tutAgendarSalvar();
}
function tutAgendarSalvar() {
  clearTimeout(TUT.salvarT);
  TUT.salvarT = setTimeout(async () => {
    try {
      const j = await postarBruto(API + 'configuracoes', { acao: 'tutorial', tutorial: TUT.feitos });
      if (typeof CFG !== 'undefined' && CFG.dados) CFG.dados.tutorial = j.tutorial || {};
    } catch (e) { toast('Não foi possível gravar o progresso do tutorial: ' + e.message, true); }
  }, 500);
}
async function tutCarregar() {
  if (TUT.carregado) return;
  try {
    const c = (typeof cfgCarregar === 'function') ? await cfgCarregar() : await fetch(API + 'configuracoes', { cache: 'no-store' }).then(r => r.json());
    TUT.feitos = (c && c.tutorial && typeof c.tutorial === 'object' && !Array.isArray(c.tutorial)) ? c.tutorial : {};
  } catch (e) { TUT.feitos = {}; }
  TUT.carregado = true;
}

// ------------------------------------------------------------ tela
function tutTextoBusca(t) { return [t.titulo, tx(t.titulo), t.resumo, ...t.passos.map(p => p.t), ...(t.termos || []).flat(), t.dica || ''].join(' ').toLowerCase(); }
function tutNorm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

function tutListaHtml() {
  const q = tutNorm(TUT.busca.trim());
  let h = '', achou = 0;
  TUT_MODULOS.forEach(m => {
    const ts = TUT_TOPICOS.filter(t => t.mod === m.id && (!q || tutNorm(tutTextoBusca(t)).includes(q)));
    if (!ts.length) return;
    const feitos = ts.filter(t => tutEstado(t) === 'ok').length;
    h += `<div class="tut-mod"><b>${esc(tx(m.nome))}</b><span>${feitos}/${ts.length}</span></div>`;
    ts.forEach(t => {
      achou++;
      const e = tutEstado(t);
      h += `<button type="button" class="tut-item${t.id === TUT.topico ? ' ativo' : ''}" data-tut-top="${t.id}"><i class="tut-marca tut-${e}" aria-hidden="true">${e === 'ok' ? '✓' : e === 'meio' ? '◐' : '○'}</i><span>${esc(tx(t.titulo))}</span>${tutEhNovo(t) ? '<em class="tut-novo">NOVO</em>' : ''}</button>`;
    });
  });
  return achou ? h : `<p class="nota">${esc(tx('Nenhum tópico encontrado.'))}</p>`;
}

function tutProgressoHtml() {
  const g = tutTotais();
  return `<div class="tut-prog"><b>${esc(tx('Seu progresso'))}</b><div class="tut-barra" role="progressbar" aria-valuenow="${g.pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${g.pct}%"></i></div><span>${g.pct}% · ${esc(tx('{n} de {m} passos concluídos', { n: g.n, m: g.m }))}</span></div>`;
}

function tutDetalheHtml() {
  const t = tutTopico(TUT.topico) || TUT_TOPICOS[0];
  const e = tutEstado(t), mod = TUT_MODULOS.find(m => m.id === t.mod);
  const quem = t.quem || (TUT_PERFIL[t.id] || [])[0], quando = t.quando || (TUT_PERFIL[t.id] || [])[1];
  const aviso = window.I18N_COD !== 'pt' ? `<p class="nota tut-aviso">${esc(tx('O texto do tutorial está disponível em português; os títulos e a interface estão traduzidos.'))}</p>` : '';
  const perfil = (quem || quando) ? `<dl class="tut-perfil">${quem ? `<div><dt>Quem usa</dt><dd>${esc(quem)}</dd></div>` : ''}${quando ? `<div><dt>Quando usar</dt><dd>${esc(quando)}</dd></div>` : ''}</dl>` : '';
  const termos = t.termos ? `<dl class="tut-termos">${t.termos.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>` : '';
  const passos = t.passos.length ? `<h4 class="tut-sub">Passo a passo</h4><ol class="tut-passos">${t.passos.map((p, i) => `<li class="tut-passo${tutPassoFeito(t.id, i) ? ' feito' : ''}">
      <span class="tut-num" aria-hidden="true">${i + 1}</span>
      <label><input type="checkbox" data-tut-passo="${i}"${tutPassoFeito(t.id, i) ? ' checked' : ''} aria-label="Marcar o passo ${i + 1} como lido"><span>${esc(p.t)}</span></label>
      ${p.alvo ? `<button type="button" class="link tut-mostrar" data-tut-mostrar="${i}">${esc(tx('Mostrar na tela'))} ›</button>` : ''}</li>`).join('')}</ol>` : '';
  const temGuia = t.passos.some(p => p.alvo) && !t.url;
  const ir = t.url ? `<a class="btn" href="${esc(t.url)}">${esc(tx('Abrir esta tela'))}</a>` : (t.aba && t.aba !== 'tutorial' ? `<button type="button" class="btn" data-tut-ir>${esc(tx('Abrir esta tela'))}</button>` : '');
  return `<div class="tut-cab"><span class="tut-modrot">${esc(tx(mod.nome))}${tutEhNovo(t) ? ' <em class="tut-novo">NOVO</em>' : ''}</span><span class="tut-estado tut-${e}">${esc(tx(e === 'ok' ? 'Concluído' : e === 'meio' ? 'Em andamento' : 'Não iniciado'))}</span></div>
    <h3>${esc(tx(t.titulo))}</h3>
    <h4 class="tut-sub">Para que serve</h4>
    <p class="tut-resumo">${esc(t.resumo)}</p>${aviso}${perfil}${termos}${passos}
    ${t.dica ? `<div class="tut-dica"><b>${esc(tx('Dica'))}:</b> ${esc(t.dica)}</div>` : ''}
    <div class="tut-acoes">
      ${ir}
      ${temGuia ? `<button type="button" class="btn primario" data-tut-guia>${esc(tx('Guiar passo a passo'))}</button>` : ''}
      <button type="button" class="btn" data-tut-todos="${e === 'ok' ? 0 : 1}">${esc(tx(e === 'ok' ? 'Desmarcar' : (t.passos.length ? 'Marcar tudo como lido' : 'Marcar como lido')))}</button>
      ${tutProximoBtn(t)}
    </div>`;
}

function tutProximoBtn(t) {   // "Próximo tópico ›" segue a ordem da lista
  const i = TUT_TOPICOS.indexOf(t), ordem = TUT_MODULOS.flatMap(m => TUT_TOPICOS.filter(x => x.mod === m.id));
  const k = ordem.indexOf(t); const prox = ordem[k + 1];
  return prox && i >= 0 ? `<button type="button" class="btn" data-tut-top="${prox.id}">${esc(tx('Próximo tópico'))}: ${esc(tx(prox.titulo))} ›</button>` : '';
}

function tutBoasVindasHtml() {   // para quem ainda não leu nada: o caminho mais curto
  if (tutTotais().n > 0) return '';
  return `<div class="bloco tut-bv"><div><b>Novo no sistema? Comece por aqui.</b>
    <p>Leia "Primeiro acesso: por onde começar" (2 minutos) e depois só os tópicos do seu trabalho. Em qualquer tópico, "Guiar passo a passo" mostra cada botão na própria tela.</p></div>
    <div class="tut-bv-acoes"><button type="button" class="btn primario" data-tut-top="inicio">Primeiro acesso</button><button type="button" class="btn" data-tut-top="glossario">Glossário</button></div></div>`;
}

function tutAtualizar(so) {   // so: 'lista' | 'detalhe' | undefined (tudo)
  if (!so || so === 'lista') { const l = document.getElementById('tutLista'); if (l) l.innerHTML = tutListaHtml(); }
  if (!so || so === 'detalhe') { const d = document.getElementById('tutDetalhe'); if (d) d.innerHTML = tutDetalheHtml(); }
  const p = document.getElementById('tutProg'); if (p) p.innerHTML = tutProgressoHtml();
  const bv = document.getElementById('tutBv'); if (bv) bv.innerHTML = tutBoasVindasHtml();
}

async function renderTutorial() {
  const corpo = document.getElementById('tutCorpo');
  if (!corpo) return;
  await tutCarregar();
  if (abaAtual !== 'tutorial') return;
  const h2 = document.querySelector('#aba-tutorial > .bloco-cab h2'); if (h2) h2.textContent = tx('Tutorial');
  document.getElementById('tutPdf').textContent = tx('Baixar tutorial (PDF)');
  document.getElementById('tutTour').textContent = tx('Começar visita guiada');
  if (!corpo.dataset.montado) {
    corpo.dataset.montado = '1';
    corpo.innerHTML = `<div class="bloco tut-topo"><div id="tutProg"></div><a class="btn" href="tutorial_cliente.html" target="_blank" rel="noopener">Vídeo tutorial do cliente (5 min)</a><input type="search" id="tutBusca" class="input-filtro" placeholder="${esc(tx('Buscar no tutorial…'))}" autocomplete="off"></div>
      <div id="tutBv"></div>
      <div class="tut-grade"><nav class="bloco tut-lista" id="tutLista" aria-label="${esc(tx('Todos os tópicos'))}"></nav><article class="bloco tut-detalhe" id="tutDetalhe"></article></div>`;
    corpo.addEventListener('click', tutClique);
    corpo.addEventListener('change', tutMudou);
    corpo.querySelector('#tutBusca').addEventListener('input', ev => { TUT.busca = ev.target.value; tutAtualizar('lista'); });
  }
  tutAtualizar();
}

function tutClique(ev) {
  const b = ev.target.closest('[data-tut-top], [data-tut-ir], [data-tut-guia], [data-tut-todos], [data-tut-mostrar]');
  if (!b) return;
  const t = tutTopico(TUT.topico);
  if (b.dataset.tutTop) {
    TUT.topico = b.dataset.tutTop; tutAtualizar();
    const det = document.getElementById('tutDetalhe');
    if (det && (window.innerWidth < 900 || det.getBoundingClientRect().top < 0)) det.scrollIntoView({ block: 'start', behavior: 'smooth' });
  } else if (b.hasAttribute('data-tut-ir')) mudarAba(t.aba);
  else if (b.hasAttribute('data-tut-guia')) tutIniciarTour(tutPassosDoTopico(t, 0));
  else if (b.dataset.tutMostrar !== undefined) tutIniciarTour(tutPassosDoTopico(t, Number(b.dataset.tutMostrar)));
  else if (b.dataset.tutTodos !== undefined) {
    const marcar = b.dataset.tutTodos === '1';
    t.passos.forEach((p, i) => tutMarcar(t.id, i, marcar));
    tutAtualizar();
  }
}
function tutMudou(ev) {
  const c = ev.target.closest('[data-tut-passo]');
  if (!c) return;
  tutMarcar(TUT.topico, Number(c.dataset.tutPasso), c.checked);
  tutAtualizar();
}

// ------------------------------------------------------------ visita guiada
function tutPassosDoTopico(t, desde) {
  return t.passos.map((p, i) => ({ top: t.id, i, aba: p.aba || t.aba, alvo: p.alvo || '', titulo: tx(t.titulo), texto: p.t, marca: true }))
    .filter(s => s.i >= desde);
}
function tutPassosGerais() {   // uma parada por tópico: abre a tela e destaca o primeiro elemento do tópico
  return TUT_TOPICOS.filter(t => !t.url && t.aba !== 'tutorial').map(t => {
    const p = t.passos.find(x => x.alvo) || {};
    return { top: t.id, i: -1, aba: p.aba || t.aba, alvo: p.alvo || '', titulo: tx(t.titulo), texto: t.resumo, marca: false };
  });
}

function tutVisivel(el) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}
function tutAguardarAlvo(sel, ok) {
  let n = 0;
  const tenta = () => {
    const el = sel ? document.querySelector(sel) : null;
    if (!sel || tutVisivel(el) || n++ >= 12) return ok(tutVisivel(el) ? el : null);
    setTimeout(tenta, 150);
  };
  tenta();
}

function tutIniciarTour(passos) {
  if (!passos.length) return;
  tutFecharTour(true);
  const ov = document.createElement('div');
  ov.id = 'tutOv'; ov.className = 'tut-ov';
  ov.innerHTML = '<div class="tut-foco" hidden></div><div class="tut-card" role="dialog" aria-modal="true" aria-live="polite" tabindex="-1"></div>';
  document.body.appendChild(ov);
  TUT.tour = { passos, k: 0, el: null, ov };
  TUT.tour.reposicionar = () => tutPosicionar();
  window.addEventListener('resize', TUT.tour.reposicionar);
  window.addEventListener('scroll', TUT.tour.reposicionar, true);
  TUT.tour.teclas = ev => {
    if (ev.key === 'Escape') tutFecharTour();
    else if (ev.key === 'ArrowRight' || ev.key === 'Enter') { ev.preventDefault(); tutTourIr(1); }
    else if (ev.key === 'ArrowLeft') { ev.preventDefault(); tutTourIr(-1); }
  };
  document.addEventListener('keydown', TUT.tour.teclas);
  tutTourMostrar();
}

function tutTourMostrar() {
  const T = TUT.tour; if (!T) return;
  const s = T.passos[T.k];
  if (abaAtual !== s.aba) mudarAba(s.aba);
  T.el = null;
  tutDesenharCard(s, true);
  tutAguardarAlvo(s.alvo, el => {
    if (TUT.tour !== T || T.passos[T.k] !== s) return;
    T.el = el;
    if (el) { try { el.scrollIntoView({ block: el.getBoundingClientRect().height > innerHeight * .7 ? 'nearest' : 'center', inline: 'nearest' }); } catch (e) { /* sem rolagem */ } }
    tutDesenharCard(s, false);
    tutPosicionar();
  });
}

function tutDesenharCard(s, carregando) {
  const T = TUT.tour; if (!T) return;
  const card = T.ov.querySelector('.tut-card');
  const ultimo = T.k === T.passos.length - 1;
  card.innerHTML = `<div class="tut-card-cab"><span>${esc(tx('Passo {n} de {m}', { n: T.k + 1, m: T.passos.length }))}</span><b>${esc(s.titulo)}</b></div>
    <p>${esc(s.texto)}</p>
    <div class="tut-card-bar">
      <button type="button" class="btn" data-tc="sair">${esc(tx('Sair da visita'))}</button><span class="espaco"></span>
      <button type="button" class="btn" data-tc="ant"${T.k === 0 ? ' disabled' : ''}>${esc(tx('Anterior'))}</button>
      <button type="button" class="btn primario" data-tc="prox">${esc(tx(ultimo ? 'Concluir' : 'Próximo'))}</button>
    </div>`;
  card.onclick = ev => {
    const b = ev.target.closest('[data-tc]'); if (!b) return;
    if (b.dataset.tc === 'sair') tutFecharTour();
    else tutTourIr(b.dataset.tc === 'prox' ? 1 : -1);
  };
  if (!carregando) card.querySelector('[data-tc=prox]')?.focus({ preventScroll: true });
}

function tutTourIr(d) {
  const T = TUT.tour; if (!T) return;
  const s = T.passos[T.k];
  if (d > 0 && s.marca) { tutMarcar(s.top, s.i, true); }
  const k = T.k + d;
  if (k < 0) return;
  if (k >= T.passos.length) { tutFecharTour(false, true); return; }
  T.k = k;
  tutTourMostrar();
}

function tutPosicionar() {
  const T = TUT.tour; if (!T) return;
  const foco = T.ov.querySelector('.tut-foco'), card = T.ov.querySelector('.tut-card');
  const W = innerWidth, H = innerHeight, cw = Math.min(380, W - 16);
  card.style.width = cw + 'px';
  const ch = card.offsetHeight || 160;   // altura medida já com a largura final
  const r = T.el && T.el.isConnected && tutVisivel(T.el) ? T.el.getBoundingClientRect() : null;
  if (!r) {   // sem elemento para destacar: card no centro, fundo escurecido
    foco.hidden = true; T.ov.classList.add('sem-foco');
    card.style.left = Math.max(8, (W - cw) / 2) + 'px'; card.style.top = Math.max(8, (H - ch) / 2) + 'px';
    return;
  }
  T.ov.classList.remove('sem-foco');
  const pad = 6;
  const fx = Math.max(0, r.left - pad), fy = Math.max(0, r.top - pad);
  foco.hidden = false;
  Object.assign(foco.style, { left: fx + 'px', top: fy + 'px', width: Math.min(W - fx, r.width + pad * 2) + 'px', height: Math.min(H - fy, r.height + pad * 2) + 'px' });
  let top;
  if (r.bottom + pad + 12 + ch <= H) top = r.bottom + pad + 12;
  else if (r.top - pad - 12 - ch >= 8) top = r.top - pad - 12 - ch;
  else top = H - ch - 12;   // alvo muito alto: card na parte de baixo da tela
  const left = Math.min(Math.max(8, r.left), W - cw - 8);
  card.style.left = left + 'px'; card.style.top = Math.max(8, Math.min(top, H - ch - 8)) + 'px';
}

function tutFecharTour(silencioso, concluiu) {
  const T = TUT.tour; if (!T) return;
  window.removeEventListener('resize', T.reposicionar);
  window.removeEventListener('scroll', T.reposicionar, true);
  document.removeEventListener('keydown', T.teclas);
  T.ov.remove();
  TUT.tour = null;
  if (silencioso) return;
  if (concluiu) toast(tx('Visita concluída!'));
  mudarAba('tutorial');   // volta ao tutorial com o progresso atualizado
}

// ------------------------------------------------------------ PDF
function tutHtml(escopo) {
  const mods = TUT_MODULOS.filter(m => escopo === 'tudo' || m.id === escopo);
  const quando = new Date().toLocaleString(window.I18N_LOCALE || 'pt-BR', { timeZone: 'America/Sao_Paulo' });
  const g = tutTotais();
  const indice = `<ol class="tut-pdf-ind">${mods.map(m => `<li><b>${esc(tx(m.nome))}</b>: ${TUT_TOPICOS.filter(t => t.mod === m.id).map(t => esc(tx(t.titulo))).join(' · ')}</li>`).join('')}</ol>`;
  const corpo = mods.map(m => `<h2>${esc(tx(m.nome))}</h2>` + TUT_TOPICOS.filter(t => t.mod === m.id).map(t => `<section class="tut-pdf-top">
      <h3>${esc(tx(t.titulo))} <small>· ${esc(tx(tutEstado(t) === 'ok' ? 'Concluído' : tutEstado(t) === 'meio' ? 'Em andamento' : 'Não iniciado'))}</small></h3>
      <p>${esc(t.resumo)}</p>
      ${(t.quem || TUT_PERFIL[t.id]) ? `<p class="tut-pdf-perfil"><b>Quem usa:</b> ${esc(t.quem || TUT_PERFIL[t.id][0])} · <b>Quando:</b> ${esc(t.quando || TUT_PERFIL[t.id][1])}</p>` : ''}
      ${t.termos ? `<dl class="tut-pdf-termos">${t.termos.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}
      <ol class="tut-pdf-passos">${t.passos.map((p, i) => `<li><span class="cx">${tutPassoFeito(t.id, i) ? '☑' : '☐'}</span> ${esc(p.t)}</li>`).join('')}</ol>
      ${t.dica ? `<p class="tut-pdf-dica"><b>${esc(tx('Dica'))}:</b> ${esc(t.dica)}</p>` : ''}
    </section>`).join('')).join('');
  const css = `<style>.tut-pdf-ind{margin:6px 0 4px 18px;padding:0}.tut-pdf-ind li{margin:3px 0}.tut-pdf-top{margin:0 0 14px;padding:10px 12px;border:1px solid #d5dbe3;border-radius:6px;page-break-inside:avoid;break-inside:avoid}
    .tut-pdf-top h3{margin:0 0 4px;font-size:14px}.tut-pdf-top h3 small{font-weight:400;color:#5b6775}.tut-pdf-top p{margin:4px 0}
    .tut-pdf-passos{margin:6px 0 4px 0;padding-left:20px}.tut-pdf-passos li{margin:4px 0;list-style:decimal}.tut-pdf-passos .cx{display:inline-block;width:1.2em;color:#1f3a5f}
    .tut-pdf-perfil{color:#3d4a5a;font-size:12px}.tut-pdf-termos dt{font-weight:700;margin-top:6px}.tut-pdf-termos dd{margin:0 0 0 12px}
    .tut-pdf-dica{background:#fff7e0;border-left:3px solid #d9a400;padding:5px 8px}</style>`;
  return tplDocumento({
    titulo: tx('Tutorial do sistema'), subtitulo: tx('Gerado em {d}', { d: quando }),
    meta: `${g.pct}% · ${tx('{n} de {m} passos concluídos', { n: g.n, m: g.m })}`,
    corpo: `<div class="pag">${indice}${corpo}</div>`, css });
}

async function tutGerarPdf(escopo) {
  try {
    await tplLogosCarregar();
    reAbrirPrevia(tutHtml(escopo), `tutorial-${hoje()}.html`, tx('Tutorial do sistema'));
  } catch (err) { toast('Não foi possível montar o tutorial: ' + err.message, true); }
}

document.addEventListener('click', ev => {
  if (ev.target.closest('#tutTour')) { tutIniciarTour(tutPassosGerais()); return; }
  if (ev.target.closest('#tutPdf')) {
    const d = document.getElementById('dlgTutPdf'); if (!d) return;
    const mod = TUT_TOPICOS.find(t => t.id === TUT.topico)?.mod || 'ini';
    d.querySelector('[data-tut-escopo=mod] span').textContent = tx('Só o módulo aberto') + ' (' + tx(TUT_MODULOS.find(m => m.id === mod).nome) + ')';
    d.querySelector('[data-tut-escopo=tudo] span').textContent = tx('Tudo');
    d.querySelector('h2').textContent = tx('Escolha o que entra no PDF');
    d.querySelector('[data-tut-cancelar]').textContent = tx('Cancelar');
    d.querySelector('button[type=submit]').textContent = tx('Gerar PDF');
    d.dataset.mod = mod;
    d.showModal();
  }
  if (ev.target.closest('[data-tut-cancelar]')) document.getElementById('dlgTutPdf')?.close();
});
document.addEventListener('submit', ev => {
  if (ev.target.id !== 'tutPdfForm') return;
  ev.preventDefault();
  const d = document.getElementById('dlgTutPdf');
  const v = ev.target.querySelector('input[name=escopo]:checked')?.value || 'tudo';
  d.close();
  tutGerarPdf(v === 'mod' ? d.dataset.mod : 'tudo');
});

// Planejamento: prioridade Baixa, Normal, Alta ou Urgente por atividade, exibida na tela, CSV e relatório. Planos antigos: Normal.
