'use strict';
// ------------------------------------------------------------------------------------------------
// PLANEJAMENTO — DOCUMENTO PARA BAIXAR (botão "Baixar planejamento" da aba Planejamento)
// Gera um arquivo HTML único (abre em qualquer navegador; Ctrl+P salva em PDF) com: resumo, fluxo executivo,
// cada atividade explicada na ordem do fluxo da obra, situação atual e o impacto de não alcançar o objetivo.
// Depende de planos.js e app.js: PL, plCalc, plPlano, plDias, plFmt, plFmtTaxa, plBase, ganNorm, contarDiasUteis,
// somarDiasUteis, fdA, esc, cap, nf, toast.
// ------------------------------------------------------------------------------------------------

// ---------------------------------------------------------------- base de conhecimento: etapas do fluxo
// Fluxo do galpão principal e dos anexos, na ordem de execução. `apoio` = etapa sem linha própria no cronograma.
const PLD_FLUXOS = {
  galpao: {
    nome: 'Galpão principal',
    etapas: [
      { id: 'g1', nome: 'Chegada de material', apoio: 'Etapa de apoio: acompanhe pelo módulo Estoque (remessas, saldo e alertas) e confirme as datas de entrega com o fornecedor.',
        oque: 'Recebimento na obra dos materiais da frente (joists, vigas, terças, telhas, calhas, rufos e fixadores) conforme romaneio e cronograma de remessas.',
        importa: 'É a largada de toda a cadeia: nenhuma etapa produz sem material em campo na data certa e na quantidade certa.',
        impacto: ['<b>Prazo:</b> equipe e equipamentos parados esperando material; cada dia sem entrega desloca todas as etapas seguintes.',
          '<b>Custo:</b> mão de obra e guindaste em espera (standby), horas improdutivas e possível mobilização duplicada.',
          '<b>Qualidade:</b> entregas fora de sequência obrigam a montar “o que tem” e não “o que deve”, gerando retrabalho.'],
        recupera: ['Cobrar o fornecedor com o cronograma de remessas por rua/eixo e data.', 'Revisar semanalmente o saldo do Estoque contra o consumo previsto.', 'Priorizar a antecipação do material que libera o caminho crítico.'] },
      { id: 'g2', nome: 'Descarregamento', apoio: 'Etapa de apoio: sem linha própria no cronograma; acompanhe pelo recebimento das remessas e pelo conferido no Estoque.',
        oque: 'Descarga dos caminhões com conferência de nota fiscal, quantidade, identificação e avarias, e armazenamento organizado por tipo, rua e eixo.',
        importa: 'Material conferido e bem armazenado evita perda de tempo na montagem e descobre falta ou avaria a tempo de repor.',
        impacto: ['<b>Prazo:</b> caminhão retido, descarga lenta e material misturado atrasam a pré-montagem e a montagem.',
          '<b>Custo:</b> estadia de caminhão e movimentação dupla de peças.', '<b>Qualidade/segurança:</b> avaria ou falta descoberta tarde; peças empilhadas sem critério oferecem risco de acidente.'],
        recupera: ['Definir área de descarga e de estoque por rua/eixo antes da chegada.', 'Conferir no ato e lançar a remessa no sistema no mesmo dia.', 'Escalonar entregas para não saturar o equipamento de descarga.'] },
      { id: 'g3', nome: 'Pré-montagem de joist',
        oque: 'Montagem em solo dos conjuntos de joist (ligações, apoios, travessas e fixadores do kit), deixando-os prontos para o içamento.',
        importa: 'Trabalhar no chão é mais rápido, seguro e controlável do que em altura; forma o “pulmão” de joists prontas que mantém o guindaste produzindo.',
        impacto: ['<b>Prazo:</b> o pulmão de joists prontas acaba e o içamento para (guindaste parado) ou passa a montar em altura, bem mais lento.',
          '<b>Segurança:</b> mais trabalho em altura, aumentando exposição a risco.', '<b>Custo:</b> guindaste e equipe de içamento ociosos; retrabalho de ajuste em altura.'],
        recupera: ['Reforçar a equipe de pré-montagem ou abrir segundo turno/frente de montagem em solo.', 'Priorizar a pré-montagem na ordem do içamento (rua a rua).', 'Verificar se há kit de fixadores completo antes de iniciar cada lote.'] },
      { id: 'g4', nome: 'Montagem de vigas',
        oque: 'Içamento e instalação das vigas de cobertura sobre os pilares, com prumo, alinhamento e torque dos parafusos.',
        importa: 'As vigas são o apoio das joists: sem elas não há onde assentar a cobertura. Compõem o caminho crítico da estrutura.',
        impacto: ['<b>Prazo:</b> joists não podem ser içadas sem as vigas do vão; o atraso se propaga integralmente até as telhas.',
          '<b>Qualidade:</b> pressa gera desalinhamento e retrabalho de torque e prumo que aparece só no checklist.', '<b>Custo:</b> guindaste alugado parado ou subutilizado e janela de equipamento perdida.'],
        recupera: ['Garantir guindaste e equipe de montagem dedicados às vigas no período.', 'Montar as vigas na frente do içamento de joists (rua adiantada).', 'Apontar a produção diária para detectar queda de ritmo cedo.'] },
      { id: 'g5', nome: 'Montagem de joist',
        oque: 'Içamento, posicionamento e fixação das joists entre as vigas, conforme o plano de montagem por rua.',
        importa: 'Forma o vão da cobertura e é a atividade de maior produção em unidades por dia; é gargalo típico e puxa contraventamento, checklist e telhas.',
        impacto: ['<b>Prazo:</b> cada dia perdido desloca o contraventamento, o checklist e a cobertura inteira — é caminho crítico direto.',
          '<b>Qualidade:</b> com prazo apertado, cresce o risco de montagem sem o travamento provisório adequado.', '<b>Contrato/BM:</b> atrasa a medição do item de joists e o faturamento associado.'],
        recupera: ['Aumentar a meta/dia com segunda frente de içamento ou turno estendido, se a segurança permitir.', 'Manter o pulmão de joists pré-montadas sempre à frente do guindaste.', 'Eliminar paradas: calços, acessos e plano de içamento liberados antes.'] },
      { id: 'g6', nome: 'Contraventamentos',
        oque: 'Instalação dos travamentos (barras em X e travessas) que dão estabilidade global e lateral à estrutura de cobertura.',
        importa: 'Sem contraventamento a estrutura não é estável nem para receber as telhas; é condição de liberação do checklist.',
        impacto: ['<b>Segurança:</b> risco de instabilidade lateral e flambagem durante a montagem e sob vento — a consequência mais grave desta etapa.',
          '<b>Prazo:</b> o checklist não é liberado e a cobertura não pode ser fechada.', '<b>Contrato:</b> possível embargo da fiscalização/projetista até regularizar.'],
        recupera: ['Instalar o contraventamento provisório já durante o içamento e o definitivo logo após cada trecho.', 'Controlar por eixo/trecho (mapa de contraventamento do sistema).', 'Não liberar telhas sem o trecho contraventado e conferido.'] },
      { id: 'g7', nome: 'Checklist', apoio: 'Etapa de controle: sem linha própria no cronograma; registre a verificação (prumo, alinhamento, torque, contraventamento, retoque) e as fotos como evidência.',
        oque: 'Verificação final da estrutura montada (prumo, alinhamento, nível, torque de parafusos, soldas, contraventamentos e retoque de pintura), com registro e evidências.',
        importa: 'É o portão de qualidade que libera a cobertura: garante que a estrutura está correta antes de ser coberta e de ser medida.',
        impacto: ['<b>Qualidade/custo:</b> telha instalada sobre estrutura não conferida vira retrabalho com desmontagem de cobertura — o mais caro da obra.',
          '<b>Contrato/BM:</b> sem evidência não há aceite do cliente nem medição da estrutura.', '<b>Prazo:</b> pendências descobertas depois paralisam as telhas.'],
        recupera: ['Fazer o checklist por trechos, em paralelo à montagem, e não só no final.', 'Corrigir as não conformidades antes de liberar a telha daquele trecho.', 'Guardar fotos e assinatura por eixo/rua.'] },
      { id: 'g8', nome: 'Perfilação de telhas',
        oque: 'Fabricação das telhas na obra (perfiladora) nos comprimentos sob medida, em m², formando o estoque para a montagem.',
        importa: 'Precisa andar adiantada em relação à montagem de telhas: é ela que mantém a equipe de cobertura sempre com material.',
        impacto: ['<b>Prazo:</b> a equipe de montagem de telhas fica sem peça e a cobertura não fecha na data.',
          '<b>Custo:</b> equipe ociosa e equipamento de perfilação com horas pagas sem produzir.', '<b>Qualidade:</b> perfilar às pressas aumenta erro de medida e perda de bobina.'],
        recupera: ['Programar a perfilação com folga sobre a montagem (estoque de pelo menos alguns dias).', 'Garantir bobinas, mão de obra e energia da perfiladora.', 'Perfilar na ordem de montagem por rua/água.'] },
      { id: 'g9', nome: 'Montagem de telhas',
        oque: 'Instalação das telhas de cobertura com fixação, sobreposição e vedação, em m².',
        importa: 'Torna a obra estanque, libera os serviços internos e é um dos marcos mais visíveis para o cliente.',
        impacto: ['<b>Prazo/contrato:</b> marco contratual da cobertura; atraso gera multa, pressão do cliente e atrasa as disciplinas internas.',
          '<b>Qualidade:</b> obra exposta à chuva danifica pisos e equipamentos e gera infiltração.', '<b>Cascata:</b> calhas, rufos e acabamentos dependem das telhas.'],
        recupera: ['Aumentar equipes e frentes de telhamento, mantendo a perfilação adiantada.', 'Trabalhar por água completa para entregar trechos já estanques.', 'Planejar janelas de clima e plano de contingência contra chuva.'] },
      { id: 'g10', nome: 'Estrutura do fechamento lateral',
        oque: 'Estrutura que recebe as telhas das fachadas, montada em sequência: suporte de terças › terças › espaçadores › frechais. Não depende de nenhuma outra atividade da obra, apenas da chegada e da descarga do material.',
        importa: 'O alinhamento dos suportes define o prumo de todo o fechamento e as terças/frechais são a fixação das telhas laterais: erro aqui aparece na fachada inteira. Por ser independente, pode (e deve) andar em paralelo à cobertura.',
        impacto: ['<b>Prazo:</b> só trava as telhas do fechamento lateral e a vedação das fachadas; não atrasa a cobertura.',
          '<b>Qualidade:</b> suportes fora de prumo, terças desalinhadas ou frechais mal fixados geram fachada ondulada, retrabalho nas telhas e infiltração.',
          '<b>Custo:</b> refazer suporte já com terça e frechal montados é caro e lento; fachada aberta expõe o interior ao vento e à chuva.'],
        recupera: ['Conferir se o material (suportes, terças, espaçadores, frechais) chegou e foi descarregado: é a única dependência.', 'Liberar a topografia e a marcação dos eixos antes de instalar.', 'Montar por fachada completa na sequência suporte › terça › espaçador › frechal, conferindo prumo a cada trecho.', 'Reforçar a equipe de fechamento lateral em paralelo à cobertura se houver atraso.'] },
      { id: 'g11', nome: 'Vigas das marquises',
        oque: 'Montagem das vigas principais das marquises (em balanço), que recebem as terças e as telhas da marquise.',
        importa: 'É o apoio de toda a marquise; estrutura em balanço exige travamento e fixação corretos.',
        impacto: ['<b>Prazo:</b> terças e telhas da marquise não podem começar.', '<b>Segurança/qualidade:</b> viga em balanço sem os travamentos completos é instável.',
          '<b>Contrato:</b> a marquise costuma ser marco de fachada/entrada visto pelo cliente.'],
        recupera: ['Programar o equipamento de içamento específico para as marquises.', 'Concluir travamento e torque logo após o posicionamento.'] },
      { id: 'g12', nome: 'Telhas do fechamento lateral',
        oque: 'Instalação das telhas das fachadas laterais, em m².',
        importa: 'Fecha o galpão lateralmente, dá estanqueidade e define a imagem final da fachada.',
        impacto: ['<b>Prazo/contrato:</b> marco de fechamento; atraso mantém a obra aberta e libera tarde as disciplinas internas.', '<b>Qualidade:</b> exposição ao tempo e ao vento antes do fechamento.',
          '<b>Custo:</b> permanência prolongada de andaimes/plataformas e equipes.'],
        recupera: ['Concentrar equipes por fachada completa.', 'Manter perfilação e entrega de telhas laterais adiantadas.'] },
      { id: 'g13s', nome: 'Suportes de calha',
        oque: 'Montagem dos suportes (ganchos/mãos-francesas) que sustentam a calha, nivelados com o caimento de projeto, depois das telhas da cobertura e do fechamento lateral.',
        importa: 'O nível e o espaçamento dos suportes definem o caimento da calha: erro aqui compromete o escoamento de toda a água da cobertura.',
        impacto: ['<b>Prazo:</b> a calha da cobertura não pode ser instalada; rufos e acabamentos também esperam.', '<b>Qualidade:</b> suporte fora de nível gera empoçamento, transbordo e infiltração.', '<b>Custo:</b> refazer suporte com calha instalada exige desmontagem.'],
        recupera: ['Conferir o caimento de projeto antes de fixar os suportes.', 'Instalar por trecho logo após as telhas daquele trecho.', 'Garantir o material de suporte no Estoque antes de iniciar.'] },
      { id: 'g13', nome: 'Calha da cobertura',
        oque: 'Instalação das calhas da cobertura principal, conectadas às descidas de água pluvial.',
        importa: 'Garante o escoamento da água e a estanqueidade da cobertura; é condição para entregar a obra sem pendências.',
        impacto: ['<b>Qualidade:</b> água sem destino correto causa infiltração, manchas e corrosão.', '<b>Prazo/contrato:</b> impede o teste de estanqueidade e a entrega do trecho coberto.',
          '<b>Cascata:</b> rufos e arremates dependem das calhas posicionadas.'],
        recupera: ['Instalar as calhas logo após cada trecho de telhas.', 'Confirmar material (calha, suporte, vedação) no Estoque antes de iniciar.'] },
      { id: 'g14', nome: 'Montagem de terças da marquise',
        oque: 'Pré-montagem e montagem das terças da marquise sobre as vigas, que recebem as telhas.',
        importa: 'Estrutura secundária da marquise; define alinhamento e caimento da cobertura da marquise.',
        impacto: ['<b>Prazo:</b> impede a montagem das telhas da marquise.', '<b>Qualidade:</b> terças fora de nível comprometem o caimento e a drenagem.', '<b>Cascata:</b> telhas, calha e testeira da marquise também ficam travadas.'],
        recupera: ['Pré-montar as terças em solo enquanto as vigas são instaladas.', 'Liberar a marquise por trechos completos.'] },
      { id: 'g15', nome: 'Montagem de telhas da marquise',
        oque: 'Instalação das telhas da marquise, em m².',
        importa: 'Conclui a cobertura da marquise, protegendo entradas e acessos.',
        impacto: ['<b>Prazo/contrato:</b> acesso e fachada principais ficam sem proteção e sem fechamento.', '<b>Qualidade:</b> infiltração nas interfaces com a fachada.', '<b>Cascata:</b> impede a calha, a testeira e os rufos da marquise.'],
        recupera: ['Antecipar perfilação das telhas da marquise.', 'Usar a equipe de telhas da cobertura assim que liberada.'] },
      { id: 'g16', nome: 'Calha da marquise',
        oque: 'Instalação da calha da marquise e da descida de água pluvial correspondente, depois de montadas as telhas da marquise.',
        importa: 'Dá destino à água da marquise, que cobre acessos e circulação de pessoas; sem calha a água cai sobre a entrada.',
        impacto: ['<b>Qualidade:</b> água descendo sem controle na entrada/fachada, manchas, corrosão e infiltração na interface com a parede.', '<b>Segurança:</b> piso molhado e escorregadio em área de circulação.',
          '<b>Prazo/contrato:</b> impede o teste de estanqueidade e a entrega da marquise; testeira e rufos dependem da calha posicionada.'],
        recupera: ['Instalar a calha logo após cada trecho de telhas da marquise.', 'Conferir antes o material (calha, suportes, descida) e a declividade.', 'Alinhar com o acabamento da fachada para fechar a interface de uma vez.'] },
      { id: 'g17', nome: 'Rufos e acabamentos',
        oque: 'Instalação de rufos, arremates e calafetação da cobertura e do fechamento — o acabamento que fecha as interfaces e garante a estanqueidade final. Depende das telhas da cobertura, das telhas do fechamento lateral e da calha com seus suportes.',
        importa: 'É a última etapa e a que segura o aceite: reúne as pendências finais e a vedação das interfaces.',
        impacto: ['<b>Qualidade:</b> infiltrações pelas interfaces e reclamações no recebimento.', '<b>Contrato/BM:</b> aceite e medição final retidos enquanto houver pendências.',
          '<b>Custo:</b> equipes mobilizadas só para acabamento prolongam a obra.'],
        recupera: ['Antecipar a compra e o recebimento de rufos e acessórios.', 'Fazer os arremates por trecho, junto com a entrega parcial.', 'Manter uma lista de pendências (punch list) atualizada.'] },
      { id: 'g18', nome: 'Testeira e rufos da marquise',
        oque: 'Instalação da testeira, rufos e arremates da marquise, depois das telhas e da calha da marquise.',
        importa: 'Fecha as interfaces da marquise com a fachada e dá o acabamento visível na entrada.',
        impacto: ['<b>Qualidade:</b> infiltração na interface da marquise com a fachada e acabamento inacabado na entrada.', '<b>Contrato/BM:</b> retém o aceite da marquise.', '<b>Prazo:</b> última etapa da marquise; atrasa a entrega do trecho de entrada.'],
        recupera: ['Antecipar rufos e testeiras no Estoque.', 'Fazer os arremates por trecho assim que a calha da marquise for liberada.'] },
    ],
  },
  anexo: {
    nome: 'Anexos (Eclusa, Portaria, Refeitório, Vestiário e coberturas)',
    etapas: [
      { id: 'a1', nome: 'Chegada de material', apoio: 'Etapa de apoio: acompanhe pelo módulo Estoque (remessas dos anexos, saldo e alertas).',
        oque: 'Recebimento do material de cada anexo (estrutura, telhas, platibanda, calhas e rufos).',
        importa: 'Os anexos são frentes pequenas e dependentes de entregas pontuais; faltando uma peça a frente inteira para.',
        impacto: ['<b>Prazo:</b> a equipe dos anexos fica ociosa ou é desviada, gerando retrabalho de mobilização.', '<b>Custo:</b> hora parada e frete extra de reposição.', '<b>Cascata:</b> atrasa todas as etapas seguintes do anexo.'],
        recupera: ['Confirmar com o fornecedor o romaneio dos anexos separado do galpão.', 'Conferir o saldo no Estoque antes de mobilizar a equipe.'] },
      { id: 'a2', nome: 'Descarregamento', apoio: 'Etapa de apoio: sem linha própria no cronograma; acompanhe pela conferência das remessas.',
        oque: 'Descarga e conferência do material dos anexos, com armazenamento próximo à frente.',
        importa: 'Material conferido e armazenado por anexo evita deslocamento e troca de peças entre frentes.',
        impacto: ['<b>Prazo:</b> peças misturadas ou não conferidas atrasam o início da montagem.', '<b>Custo:</b> estadia de caminhão e movimentação dupla.', '<b>Qualidade:</b> faltas e avarias descobertas tarde.'],
        recupera: ['Separar a área de descarga por anexo.', 'Lançar a remessa no sistema no mesmo dia.'] },
      { id: 'a3', nome: 'Montagem de estrutura',
        oque: 'Montagem da estrutura metálica do anexo (pilares, vigas, joists e terças, conforme cada anexo).',
        importa: 'É a base de todo o anexo: nada acima dela (telhas, platibanda, calhas) começa sem ela.',
        impacto: ['<b>Prazo:</b> bloqueia telhas, platibanda, calhas e rufos do anexo.', '<b>Qualidade:</b> correções depois de coberta a estrutura são caras.', '<b>Contrato/BM:</b> atrasa a medição da estrutura do anexo.'],
        recupera: ['Definir a ordem dos anexos e dedicar equipe e equipamento a cada um.', 'Aproveitar o equipamento de içamento do galpão em janelas livres.'] },
      { id: 'a4', nome: 'Montagem de telhas',
        oque: 'Instalação das telhas de cobertura do anexo.',
        importa: 'Fecha a cobertura do anexo e o protege das chuvas.',
        impacto: ['<b>Prazo/contrato:</b> anexo sem vedação não libera serviços internos.', '<b>Qualidade:</b> infiltração e danos ao interior.', '<b>Cascata:</b> platibanda, calhas e rufos esperam as telhas.'],
        recupera: ['Reaproveitar a equipe de telhas do galpão quando liberada.', 'Confirmar perfilação e material de fixação antes de iniciar.'] },
      { id: 'a5', nome: 'Montagem de platibanda',
        oque: 'Montagem da estrutura da platibanda (estrutura de suporte do fechamento da altura superior do anexo).',
        importa: 'É a estrutura que recebe as telhas/ACM da platibanda e define o acabamento visual do anexo.',
        impacto: ['<b>Prazo:</b> bloqueia o fechamento da platibanda, calhas e rufos.', '<b>Qualidade:</b> prumo e alinhamento ruins aparecem no acabamento final.', '<b>Contrato:</b> item de fachada visível ao cliente.'],
        recupera: ['Programar a platibanda logo após a estrutura do anexo.', 'Conferir o projeto de detalhes da platibanda antes da montagem.'] },
      { id: 'a6', nome: 'Telhas da platibanda',
        oque: 'Instalação das telhas ou do fechamento (inclui ACM, quando previsto) da platibanda.',
        importa: 'Conclui o fechamento do anexo e dá a aparência final da fachada.',
        impacto: ['<b>Prazo/contrato:</b> fachada incompleta no recebimento.', '<b>Qualidade:</b> infiltração pelo topo e pela interface com a cobertura.', '<b>Cascata:</b> calhas e rufos dependem do fechamento pronto.'],
        recupera: ['Antecipar a compra de painéis/telhas e acessórios.', 'Usar a equipe de fechamento lateral do galpão assim que liberada.'] },
      { id: 'a7', nome: 'Calhas',
        oque: 'Instalação das calhas e das descidas pluviais do anexo.',
        importa: 'Garante o escoamento e a durabilidade da cobertura e do fechamento.',
        impacto: ['<b>Qualidade:</b> água fora de controle causa infiltração e corrosão.', '<b>Prazo:</b> impede o teste de estanqueidade e a entrega.', '<b>Cascata:</b> os rufos dependem das calhas posicionadas.'],
        recupera: ['Instalar assim que cada trecho de telhas for concluído.', 'Conferir material e declividade antes de fixar.'] },
      { id: 'a8', nome: 'Rufos e acabamentos',
        oque: 'Rufos, arremates, testeiras e calafetação do anexo.',
        importa: 'Fecha as interfaces e libera o anexo para aceite.',
        impacto: ['<b>Qualidade:</b> infiltração pelas emendas e reclamação no recebimento.', '<b>Contrato/BM:</b> aceite e medição final do anexo retidos.', '<b>Custo:</b> equipe mobilizada só para pendências.'],
        recupera: ['Fazer arremates por trecho já pronto.', 'Manter lista de pendências do anexo atualizada.'] },
    ],
  },
};
const PLD_ORDEM = { galpao: PLD_FLUXOS.galpao.etapas.map(e => e.id), anexo: PLD_FLUXOS.anexo.etapas.map(e => e.id) };

// Regras de enquadramento: o nome da atividade do cronograma → etapa(s) do fluxo. A primeira regra que combinar vale.
const PLD_REGRAS = {
  galpao: [
    [/MARQUISE.*VIGAS/, ['g11']], [/MARQUISE.*TERCAS/, ['g14']], [/MARQUISE.*TELHAS/, ['g15']], [/MARQUISE.*CALHAS/, ['g16']],
    [/MARQUISE.*(TESTEIRA|RUFO|ARREMATE)/, ['g18']],
    [/FECH.*LATERAL.*(ESTRUTURA|TERCAS|SUPORTE|ESPACADOR|FRECHAL)/, ['g10']], [/^FECHAMENTO|FECH.*LATERAL/, ['g12']],
    [/CONTRAVENT/, ['g6']], [/CHECKLIST|CHECK LIST/, ['g7']],
    [/PREMONT|PRE MONT/, ['g3']], [/VIGAS/, ['g4']], [/ICAMENTO|JOIST/, ['g5']],
    [/PERFILACAO/, ['g8']], [/TELHAR|TELHAS/, ['g9']], [/SUPORTE.*CALHA/, ['g13s']], [/CALHAS/, ['g13']], [/ARREMATES|RUFOS/, ['g17']],
  ],
  anexo: [
    [/PLATIBANDA.*TELHAS|FECHAMENTO ACM/, ['a6']], [/PLATIBANDA/, ['a5']],
    [/RUFOS|ARREMATES|TESTEIRA/, ['a8']], [/CALHAS/, ['a7']],
    [/TELHAS|COBERTURA AREA/, ['a4']], [/VIGAS|TERCAS|PILARES|JOIST|ESTRUTURA/, ['a3']],
  ],
};
// 'galpao' = tudo cuja frente começa com GALPÃO (inclui a marquise); o resto entra no fluxo dos anexos
const pldFluxoDe = frente => (/^GALPAO/.test(ganNorm(frente)) ? 'galpao' : 'anexo');
function pldEtapasDe(x) {
  const it = x.it, fluxo = pldFluxoDe(it.frente);
  // atividade do catálogo ("Instalação de vigas principais · 3.1.3-01"): a frente (marquise, fechamento lateral) entra no texto para achar a etapa certa
  const serv = ganNorm((fluxo === 'galpao' && x.ativ?.it?._bmAt ? it.frente + ' ' : '') + (x.ativ?.it?.servico || it.atividade)).replace(/PRE[-\s]+MONT/g,'PRE MONT');
  const reg = PLD_REGRAS[fluxo].find(([re]) => re.test(serv));
  return { fluxo, ids: reg ? reg[1] : [] };
}
const pldEtapa = (fluxo, id) => PLD_FLUXOS[fluxo].etapas.find(e => e.id === id);
// ---------------------------------------------------------------- dependências entre as etapas (editáveis na aba Planejamento › Fluxo da obra)
// Cada etapa depende de outras: o padrão abaixo vale até a obra definir o seu (sistema.fluxo_config, vem no modelo como M.fluxo_config).
// Tudo é derivado daí: o que cada etapa espera, o que ela empurra (cascata), o que é cadeia principal e o que é ramo independente.
const PLD_DEP_PADRAO = {
  galpao: { g1: [], g2: ['g1'], g3: ['g2'], g4: ['g3'], g5: ['g4'], g6: ['g5'], g7: ['g6'], g8: ['g7'], g9: ['g8'], g10: ['g2'], g11: ['g2'],
    g12: ['g9', 'g10'], g13s: ['g12'], g13: ['g9', 'g12', 'g13s'], g14: ['g11'], g15: ['g14'], g16: ['g15'], g17: ['g9', 'g12', 'g13s', 'g13'], g18: ['g16'] },
  anexo: { a1: [], a2: ['a1'], a3: ['a2'], a4: ['a3'], a5: ['a4'], a6: ['a5'], a7: ['a6'], a8: ['a7'] },
};
const pldCfgFluxo = () => (typeof M !== 'undefined' && M && M.fluxo_config) || {};
function pldDeps(fluxo, id) {
  const c = pldCfgFluxo()[fluxo]?.[id]?.dep;
  const ids = new Set(PLD_FLUXOS[fluxo].etapas.map(e => e.id));
  return (Array.isArray(c) ? c : PLD_DEP_PADRAO[fluxo][id] || []).filter(d => ids.has(d) && d !== id);
}
const pldDepsPersonalizadas = (fluxo, id) => Array.isArray(pldCfgFluxo()[fluxo]?.[id]?.dep);
// ancestrais (tudo de que a etapa depende, direta e indiretamente) e sucessores (tudo o que ela empurra)
function pldAnc(fluxo, id) {
  const vistos = new Set(), fila = [...pldDeps(fluxo, id)];
  while (fila.length) { const d = fila.shift(); if (vistos.has(d)) continue; vistos.add(d); fila.push(...pldDeps(fluxo, d)); }
  return [...vistos];
}
const pldSuc = (fluxo, id) => PLD_FLUXOS[fluxo].etapas.map(e => e.id).filter(o => o !== id && pldAnc(fluxo, o).includes(id));
// vizinhos entre as etapas PRESENTES no plano: se uma etapa do caminho não está no plano, atravessa-se por ela
function pldAntPresentes(fluxo, id, presentes) {
  const r = new Set(), vistos = new Set(), fila = [...pldDeps(fluxo, id)];
  while (fila.length) { const d = fila.shift(); if (vistos.has(d)) continue; vistos.add(d); if (presentes.has(d)) r.add(d); else fila.push(...pldDeps(fluxo, d)); }
  return [...r];
}
const pldSucPresentes = (fluxo, id, presentes) => [...presentes].filter(o => o !== id && pldAntPresentes(fluxo, o, presentes).includes(id));
// disposição do fluxo do plano: cadeia principal = maior caminho; o resto são ramos (grupos ligados entre si) que entram e saem da cadeia
function pldLayout(fluxo, ids) {
  const pres = new Set(ids), ord = PLD_ORDEM[fluxo], todos = PLD_FLUXOS[fluxo].etapas.map(e => e.id);
  const dep = Object.fromEntries(ids.map(id => [id, pldAntPresentes(fluxo, id, pres)]));
  // a cadeia principal é a mesma em qualquer plano: maior caminho do fluxo COMPLETO (depois filtrada pelas etapas presentes)
  const prof = {}, vindo = {};
  const calc = id => {
    if (prof[id] != null) return prof[id];
    prof[id] = 1; vindo[id] = null;
    pldDeps(fluxo, id).forEach(d => { const v = calc(d) + 1; if (v > prof[id]) { prof[id] = v; vindo[id] = d; } });
    return prof[id];
  };
  todos.forEach(calc);
  let fim = todos[0];
  todos.forEach(id => { if (prof[id] > prof[fim] || (prof[id] === prof[fim] && ord.indexOf(id) > ord.indexOf(fim))) fim = id; });
  const caminho = [];
  for (let id = fim; id; id = vindo[id]) caminho.unshift(id);
  const main = caminho.filter(id => pres.has(id));
  const outros = ids.filter(id => !main.includes(id)), grupos = [], visto = new Set();
  outros.forEach(id => {
    if (visto.has(id)) return;
    const comp = [], fila = [id];
    while (fila.length) {
      const a = fila.shift(); if (visto.has(a)) continue; visto.add(a); comp.push(a);
      outros.forEach(b => { if (!visto.has(b) && (dep[a].includes(b) || dep[b].includes(a))) fila.push(b); });
    }
    comp.sort((a, b) => prof[a] - prof[b] || ord.indexOf(a) - ord.indexOf(b));
    const entradas = [...new Set(comp.flatMap(a => dep[a]).filter(d => !comp.includes(d)))].sort((a, b) => ord.indexOf(a) - ord.indexOf(b));
    const saidas = ids.filter(o => !comp.includes(o) && dep[o].some(d => comp.includes(d))).sort((a, b) => ord.indexOf(a) - ord.indexOf(b));
    grupos.push({ ids: comp, entradas, saidas });
  });
  return { main, grupos, dep };
}

// ---------------------------------------------------------------- portões do fluxo (perguntas de liberação)
// Chegada de material, descarregamento e checklist não têm linha no cronograma: viram perguntas feitas a cada atividade.
// Sim = prossegue para a próxima pergunta/etapa; Não = RETORNA para aquela etapa e a atividade fica bloqueada até virar Sim.
// Resposta gravada por atividade em it.portoes[k] = { r: 'sim'|'nao', em, por, prev (previsão, quando "não"), obs }.
const PLD_PORTOES = [
  { k: 'material', etapa: { galpao: 'g1', anexo: 'a1' }, rot: 'Material chegou?', pergunta: 'O material desta atividade chegou à obra?', nao: 'Retorna para “Chegada de material”: aguardando o material' },
  { k: 'descarga', etapa: { galpao: 'g2', anexo: 'a2' }, rot: 'Foi descarregado?', pergunta: 'O material foi descarregado e conferido?', nao: 'Retorna para “Descarregamento”: aguardando a descarga e a conferência' },
  { k: 'checklist', etapa: { galpao: 'g7' }, rot: 'Checklist aprovado?', pergunta: 'O checklist da estrutura foi realizado e aprovado?', nao: 'Retorna para “Checklist”: aguardando a verificação e a aprovação' },
];
const PLD_ETAPA_PORTAO = { g1: 'material', a1: 'material', g2: 'descarga', a2: 'descarga', g7: 'checklist' };
const pldPortaoR = (x, k) => x.it.portoes?.[k]?.r || '';
// perguntas que valem para a atividade: material e descarga para todas; checklist só para o que vem depois dele no fluxo do galpão
function pldPortoesDe(x) {
  const m = pldEtapasDe(x);
  return PLD_PORTOES.filter(g => g.etapa[m.fluxo] && (g.k !== 'checklist' || (m.fluxo === 'galpao' && m.ids.some(id => pldAnc('galpao', id).includes('g7')))));   // checklist só para quem depende dele
}
function pldPortaoEstado(x) {
  if (x.status === 'CONCLUÍDO') return { estado: 'concluida', rot: 'concluída', cls: 'ok' };
  const m = pldEtapasDe(x);
  for (const g of pldPortoesDe(x)) {
    const r = pldPortaoR(x, g.k), etapa = pldEtapa(m.fluxo, g.etapa[m.fluxo]);
    if (r === 'nao') return { estado: 'retorna', g, etapa, rot: 'retorna', cls: 'ruim', prev: x.it.portoes[g.k].prev || null };
    if (r !== 'sim') return { estado: 'pendente', g, etapa, rot: 'a confirmar', cls: 'pend' };
  }
  return { estado: 'liberada', rot: 'liberada', cls: 'ok' };
}
// situação de uma etapa de portão (Chegada de material / Descarregamento / Checklist) somando as respostas das atividades
function pldStatusPortao(fluxo, k, c) {
  const ls = c.itens.filter(x => pldEtapasDe(x).fluxo === fluxo && x.status !== 'CONCLUÍDO' && pldPortoesDe(x).some(g => g.k === k));
  if (!ls.length) return { rot: 'sem atividades', cls: 'nd' };
  const ordem = PLD_PORTOES.map(g => g.k), considera = x => pldPortoesDe(x).filter(g => ordem.indexOf(g.k) < ordem.indexOf(k)).every(g => pldPortaoR(x, g.k) === 'sim');
  const nao = ls.filter(x => pldPortaoR(x, k) === 'nao').length;
  if (nao) return { rot: `retorna (${nao})`, cls: 'ruim' };
  const aptas = ls.filter(considera);
  if (!aptas.length) return { rot: 'aguarda etapa anterior', cls: 'pend' };
  return aptas.length === ls.length && aptas.every(x => pldPortaoR(x, k) === 'sim') ? { rot: 'liberado', cls: 'ok' } : { rot: 'a confirmar', cls: 'pend' };
}
// dias úteis de bloqueio sobre o início previsto (previsão informada na resposta "não"; sem previsão, do início previsto até a referência)
function pldBloqueioDias(x, est, baseRef) {
  const ini = x.it.inicio;
  if (est.prev) return est.prev > ini ? contarDiasUteis(ini, est.prev) : 0;
  return ini < baseRef ? contarDiasUteis(ini, baseRef) : 0;
}
// ---------------------------------------------------------------- situação por etapa (pior caso entre as atividades)
const PLD_PESO_ST = { 'ATRASADO': 4, 'NO LIMITE': 3, 'A INICIAR': 2, 'NO PRAZO': 1, 'ADIANTADO': 1, 'CONCLUÍDO': 0 };
function pldStatusEtapa(itens) {
  if (!itens.length) return { rot: 'sem lançamento', cls: 'nd' };
  if (itens.every(x => x.status === 'CONCLUÍDO')) return { rot: 'concluída', cls: 'ok' };
  const pior = itens.reduce((p, x) => (PLD_PESO_ST[x.status] > PLD_PESO_ST[p] ? x.status : p), 'CONCLUÍDO');
  return { 'ATRASADO': { rot: 'atrasada', cls: 'ruim' }, 'NO LIMITE': { rot: 'no limite', cls: 'alerta' }, 'A INICIAR': { rot: 'a iniciar', cls: 'pend' } }[pior] || { rot: 'no prazo', cls: 'ok' };
}

// ---------------------------------------------------------------- cálculo de atraso e impacto por atividade
function pldAtraso(x, base) {
  const it = x.it;
  if (x.status === 'CONCLUÍDO') return { dias: 0, proj: x.concluiu || null };
  const est = pldPortaoEstado(x);
  if (est.estado === 'retorna') {            // bloqueada por material/descarga/checklist: o fim desloca o que o bloqueio já custou
    const d = pldBloqueioDias(x, est, base);
    if (d > 0) return { dias: d, proj: somarDiasUteis(it.fim, d), bloqueada: true };
  }
  const proj = x.terminaRitmo;
  if (proj && proj > it.fim) return { dias: contarDiasUteis(it.fim, proj), proj };
  if (!proj && base > it.fim && x.falta > 0) return { dias: contarDiasUteis(it.fim, base), proj: null, vencida: true };
  return { dias: 0, proj };
}
// sucessoras: atividades do plano nas etapas seguintes (mesmo fluxo; nos anexos, do mesmo anexo)
function pldSucessoras(c, x) {
  const e = pldEtapasDe(x);
  if (!e.ids.length) return [];
  const ordem = PLD_ORDEM[e.fluxo], suc = new Set(e.ids.flatMap(id => pldSuc(e.fluxo, id)));
  return c.itens.filter(y => y !== x).map(y => ({ y, e: pldEtapasDe(y) }))
    .filter(({ y, e: ey }) => ey.fluxo === e.fluxo && ey.ids.length && ey.ids.some(id => suc.has(id)) && !ey.ids.some(id => e.ids.includes(id)) && (e.fluxo === 'galpao' || y.it.frente === x.it.frente))
    .sort((a, b) => Math.min(...a.e.ids.map(id => ordem.indexOf(id))) - Math.min(...b.e.ids.map(id => ordem.indexOf(id))));
}
// ---------------------------------------------------------------- curva S em SVG (planejado × realizado × projeção)
function pldCurvaSvg(c) {
  const W = 760, H = 250, ml = 38, mr = 14, mt = 12, mb = 34, n = c.diasPlano.length;
  if (n < 2) return '';
  const X = i => ml + (W - ml - mr) * i / (n - 1), Y = v => mt + (H - mt - mb) * (1 - v / 100);
  const linha = (arr, cor, tr) => {
    let d = '', abre = false;
    arr.forEach((v, i) => { if (v == null) { abre = false; return; } d += `${abre ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)} `; abre = true; });
    return d ? `<path d="${d}" fill="none" stroke="${cor}" stroke-width="2.4" ${tr ? `stroke-dasharray="${tr}"` : ''}/>` : '';
  };
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Curva S do planejamento">`;
  [0, 25, 50, 75, 100].forEach(v => { s += `<line x1="${ml}" y1="${Y(v)}" x2="${W - mr}" y2="${Y(v)}" stroke="#d9dee7"/><text x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="10" fill="#5b6472">${v}%</text>`; });
  const passo = Math.max(1, Math.ceil(n / 8));
  c.diasPlano.forEach((d, i) => { if (i % passo === 0 || i === n - 1) s += `<text x="${X(i)}" y="${H - 14}" text-anchor="middle" font-size="10" fill="#5b6472">${esc(fdA(d).slice(0, 5))}</text>`; });
  s += linha(c.planPct, '#1d4ed8', '6 4') + linha(c.realPct, '#15803d') + linha(c.proj.map((v, i) => (v != null || i === c.diasPlano.filter(d => d <= c.base).length - 1 ? (v ?? c.realPct[i]) : null)), '#d97706', '2 3');
  s += '</svg>';
  return s;
}

// ---------------------------------------------------------------- montagem do documento
// ---------------------------------------------------------------- fluxogramas (caixas e setas em HTML/CSS — imprime e abre em qualquer navegador)
const pldNo = (cls, titulo, txt) => `<div class="fc-no ${cls}">${titulo ? `<b>${titulo}</b>` : ''}${txt ? `<span>${txt}</span>` : ''}</div>`;
const pldSeta = (rot, cls) => `<div class="fc-seta ${cls || ''}">${rot ? `<small>${rot}</small>` : ''}<i>▶</i></div>`;
const pldSetaV = (rot, cls) => `<div class="fc-setav ${cls || ''}"><i>▼</i>${rot ? `<small>${rot}</small>` : ''}</div>`;
const pldDec = txt => `<div class="fc-dec"><svg viewBox="0 0 150 92" aria-hidden="true"><polygon points="75,2 148,46 75,90 2,46" fill="#fff7ed" stroke="#b45309" stroke-width="2"/></svg><span>${txt}</span></div>`;
const PLD_CAT = [[/^Prazo/i, '⏱'], [/^Custo/i, '💲'], [/^Qualidade|^Seguran/i, '✔'], [/^Contrato|^BM/i, '📄'], [/^Cascata/i, '🔗']];
// impactos da base de dados ("<b>Prazo:</b> texto") → uma caixa vermelha curta por categoria
function pldImpactoCaixas(lista) {
  return lista.map(i => {
    const m = i.match(/^<b>([^<]*?):?<\/b>\s*(.*)$/), rot = m ? m[1] : 'Impacto', txt = m ? m[2] : i, cat = PLD_CAT.find(([re]) => re.test(rot));
    return pldNo('vm', `${cat ? cat[1] : '•'} ${esc(rot.toUpperCase())}`, txt);
  }).join('');
}
// fluxograma de uma etapa: anterior ▶ etapa ▶ decisão ─SIM▶ libera a próxima | ─NÃO▼ impactos ▼ recuperação ↩ volta à decisão
function pldFluxogramaEtapa(e, plano, i, o) {
  const fluxo = e.id[0] === 'a' ? 'anexo' : 'galpao', pres = new Set(plano.map(q => q.id));
  const ants = pldAntPresentes(fluxo, e.id, pres).map(id => plano.find(q => q.id === id)).sort((a, b) => plano.indexOf(b) - plano.indexOf(a));
  const sucs = pldSucPresentes(fluxo, e.id, pres).map(id => plano.find(q => q.id === id)).sort((a, b) => plano.indexOf(a) - plano.indexOf(b));
  const ant = ants[0], tambem = ants.slice(1), prox = sucs[0];
  const sim = o.sim || (prox ? 'Libera: ' + sucs.map(q => esc(q.nome)).join(' · ') : 'Concluído: entrega e aceite');
  const indep = fluxo === 'galpao' && !pldAnc('galpao', e.id).includes('g7') && PLD_ORDEM.galpao.indexOf(e.id) > PLD_ORDEM.galpao.indexOf('g7');
  return `<div class="fc">
    <div class="fc-linha">
      ${pldNo('cz', ant ? esc(ant.nome) : 'Início do plano', ant ? 'etapa anterior' : '')}${pldSeta()}
      ${pldNo('az fc-principal', `${i + 1} · ${esc(e.nome.toUpperCase())}`, e.oque)}${pldSeta()}
      ${pldDec(o.pergunta || 'Objetivo cumprido no prazo?')}${pldSeta('SIM', 'ok')}
      ${pldNo('vd', sim, o.simDet || '')}
    </div>
    ${indep ? '<p class="mini"><b>↔ Ramo independente:</b> não espera a cobertura principal nem o checklist.</p>' : ''}
    ${tambem.length ? `<p class="mini"><b>Depende também de:</b> ${tambem.map(q => esc(q.nome)).join(' · ')}</p>` : ''}
    ${pldSetaV(o.nao || 'NÃO', 'ruim')}
    <div class="fc-rot">IMPACTOS</div><div class="fc-linha fc-wrap">${pldImpactoCaixas(e.impacto)}</div>
    ${pldSetaV('ação')}
    <div class="fc-rot">COMO RECUPERAR</div><div class="fc-linha fc-wrap">${e.recupera.map(r => pldNo('am', '↻ AÇÃO', r)).join('')}${pldNo('cz', '↩ VOLTA À DECISÃO', 'reavaliar no apontamento diário')}</div>
  </div>`;
}
// resumo curto do bloqueio (previsão de chegada e dias úteis parados)
function pldBloqueioCurto(x, est, c) {
  const d = pldBloqueioDias(x, est, c.baseRef);
  if (est.prev) return `previsão ${fdA(est.prev)}${d ? ` · ${d} d.u. depois do início previsto` : ' · dentro do início previsto'}`;
  return x.it.inicio <= c.baseRef ? `início previsto (${fdA(x.it.inicio)}) já passou · sem previsão de chegada` : `sem previsão de chegada · início previsto ${fdA(x.it.inicio)}`;
}
// fluxograma de uma atividade do plano: liberação (material › descarga › checklist) ▶ atividade ▶ decisão ─SIM▶ libera | ─NÃO▼ atraso › empurra › precisa
function pldFluxoAtividade(x, c) {
  const it = x.it, un = esc(it.unidade), est = pldPortaoEstado(x), a = pldAtraso(x, c.base), suc = pldSucessoras(c, x);
  const stCls = PL_COR_STATUS[x.status] || 'pendente';
  const principal = pldNo('az fc-principal', esc(it.atividade), `${nf(x.pctReal * 100, 0)}% real / ${nf(x.pctPlan * 100, 0)}% previsto · falta ${plFmt(x.falta, it.unidade)} ${un}`);
  const gates = pldPortoesDe(x).map(g => {
    const r = pldPortaoR(x, g.k), rg = it.portoes?.[g.k];
    return pldNo(r === 'sim' ? 'vd' : r === 'nao' ? 'vm' : 'cz', `${r === 'sim' ? '✓' : r === 'nao' ? '✗' : '?'} ${esc(g.rot)}`, rg?.em ? esc(fdA(rg.em.slice(0, 10)) + ' ' + rg.em.slice(11)) : '');
  }).join(pldSeta());
  let corpo;
  if (est.estado === 'retorna') {
    corpo = `${pldNo('vm', '↩ RETORNA · ' + esc(est.etapa.nome.toUpperCase()), esc(pldBloqueioCurto(x, est, c)))}`;
    const d = pldBloqueioDias(x, est, c.baseRef);
    const prox = suc.length ? suc.filter(s => Math.min(...s.e.ids.map(id => PLD_ORDEM[s.e.fluxo].indexOf(id))) === Math.min(...suc[0].e.ids.map(id => PLD_ORDEM[s.e.fluxo].indexOf(id)))) : [];
    return `<div class="fc fc-atv"><div class="fc-linha fc-wrap">${gates}${pldSeta('', 'ruim')}${corpo}</div>
      <div class="fc-linha fc-wrap fc-baixo">${pldNo('cz', 'ATIVIDADE BLOQUEADA', `${esc(it.atividade)} · ${nf(x.pctReal * 100, 0)}% real`)}${d ? pldSeta('', 'ruim') + pldNo('vm', '⏱ ATRASO', `+${d} d.u. · fim ${fdA(it.fim)} → ${fdA(somarDiasUteis(it.fim, d))}`) : ''}
      ${d && prox.length ? pldSeta('', 'ruim') + pldNo('am', '🔗 EMPURRA', prox.map(({ y }) => `${esc(y.it.atividade)}: ${fdA(y.it.inicio)} → ${fdA(somarDiasUteis(y.it.inicio, d))}`).join('<br>')) : ''}</div></div>`;
  }
  if (est.estado === 'pendente') {
    return `<div class="fc fc-atv"><div class="fc-linha fc-wrap">${gates}${pldSeta()}${principal}${pldSeta()}${pldNo('cz', '? PERGUNTA A CONFIRMAR', esc(est.g.pergunta))}</div></div>`;
  }
  if (x.status === 'CONCLUÍDO') {
    return `<div class="fc fc-atv"><div class="fc-linha fc-wrap">${gates ? gates + pldSeta() : ''}${principal}${pldSeta('', 'ok')}${pldNo('vd', '✓ CONCLUÍDA', x.concluiu ? 'em ' + fdA(x.concluiu) : `${plFmt(x.realAc, it.unidade)} ${un} lançados`)}</div></div>`;
  }
  const fecha = a.dias === 0 && x.status !== 'ATRASADO';
  const prox = suc.length ? suc.filter(s => Math.min(...s.e.ids.map(id => PLD_ORDEM[s.e.fluxo].indexOf(id))) === Math.min(...suc[0].e.ids.map(id => PLD_ORDEM[s.e.fluxo].indexOf(id)))) : [];
  const simNo = pldNo('vd', prox.length ? 'Libera: ' + esc(prox.map(({ y }) => y.it.atividade).join(', ')) : 'Fim do fluxo desta frente', a.proj ? 'término projetado ' + fdA(a.proj) + ' (fim previsto ' + fdA(it.fim) + ')' : '');
  const need = x.ritmoNec != null && x.ritmoNec > 0 ? pldNo('am', '↻ PRECISA', `${plFmtTaxa(x.ritmoNec)} ${un}/dia (hoje ${plFmtTaxa(x.ritmoAtual)})`) : '';
  const nao = fecha ? '' : `<div class="fc-linha fc-wrap fc-baixo">${pldSetaV('NÃO', 'ruim')}${pldNo('vm', '⏱ ATRASO', a.dias ? `+${a.dias} d.u. · termina ${fdA(a.proj)} (fim previsto ${fdA(it.fim)})` : `${nf(x.pctReal * 100, 0)}% real contra ${nf(x.pctPlan * 100, 0)}% previsto`)}
      ${a.dias && prox.length ? pldSeta('', 'ruim') + pldNo('am', '🔗 EMPURRA', prox.map(({ y }) => `${esc(y.it.atividade)}: ${fdA(y.it.inicio)} → ${fdA(somarDiasUteis(y.it.inicio, a.dias))}`).join('<br>')) : ''}${need ? pldSeta('', 'ruim') + need : ''}</div>`;
  return `<div class="fc fc-atv"><div class="fc-linha fc-wrap">${gates ? gates + pldSeta() : ''}${principal}${pldSeta()}${pldDec('Fecha no prazo?')}${pldSeta(fecha ? 'SIM' : 'sim', fecha ? 'ok' : 'apagada')}${simNo}</div>${nao}</div>`;
}
// ---- empresas que executam cada serviço (escolhidas no 5W2H; sem escolha, as da grade de lançamentos)
const pldEmpresas = x => { const l = plEmpresasDoItem(x.it, x.ativ); return l.length ? l : ['SEM EMPRESA DEFINIDA']; };
const pldChipsEmp = x => pldEmpresas(x).map(n => `<span class="emp">${esc(n)}</span>`).join('');
// Selo de qualidade dos dados na capa: as pendências que afetam as atividades do plano (as de gravidade alta ficam listadas)
function pldQualidade(pl) {
  const itens = plQualidadeDosPlanos([pl]), altas = itens.filter(i => i.sev === 'alta');
  if (!itens.length) return '<p class="obj"><b>Qualidade dos dados:</b> <span class="emp">sem pendências nas atividades deste plano</span></p>';
  return `<p class="obj"><b>Qualidade dos dados:</b> <span class="emp" style="background:${altas.length ? '#fde2e2' : '#fff3cd'}">${itens.length} pendência(s) nas atividades deste plano (${altas.length} alta(s))</span> <span class="mini">confira os números abaixo com a área de Planejamento → Qualidade dos dados</span></p>`
    + (altas.length ? `<ul class="mini">${altas.map(i => `<li><b>${esc(i.tipo)}:</b> ${esc(i.alvo)} — ${esc(i.det)}</li>`).join('')}</ul>` : '');
}
function pldListaEmpresas(c) {
  const todas = [...new Set(c.itens.flatMap(pldEmpresas))];
  const ordem = M.empresas.map(e => e.nome);
  return todas.sort((a, b) => (ordem.indexOf(a) < 0 ? 99 : ordem.indexOf(a)) - (ordem.indexOf(b) < 0 ? 99 : ordem.indexOf(b)) || a.localeCompare(b));
}
// Serviços agrupados por empresa. Serviço dividido entre empresas (ex.: Pré-montagem EJ + CMM): quantidade e executado são a parte da empresa
// (contrato ÷ nº de empresas, e o que ela lançou), a mesma regra da Projeção (pjDaEmpresa).
function pldSecaoEmpresas(pl, c) {
  const emps = pldListaEmpresas(c);
  if (!emps.length) return '';
  const blocos = emps.map(emp => {
    const itens = c.itens.filter(x => pldEmpresas(x).includes(emp));
    const ci = typeof pjDaEmpresa === 'function' && emp !== 'SEM EMPRESA DEFINIDA' ? pjDaEmpresa({ ...c, itens }, emp, pl).itens : itens;
    const peso = soma0(ci, x => x.it.peso || 1) || 1;
    const pctR = soma0(ci, x => (x.it.peso || 1) * x.pctReal) / peso * 100, pctP = soma0(ci, x => (x.it.peso || 1) * x.pctPlan) / peso * 100;
    const atras = ci.filter(x => x.status === 'ATRASADO').length, concl = ci.filter(x => x.status === 'CONCLUÍDO').length;
    const linhas = ci.sort((a, b) => a.it.frente.localeCompare(b.it.frente) || a.it.inicio.localeCompare(b.it.inicio)).map(x => {
      const it = x.it, un = it.unidade, outras = pldEmpresas(x).filter(n => n !== emp), m = pldEtapasDe(x);
      return `<tr><td><b>${esc(it.atividade)}</b><div class="mini">${esc(cap(it.frente))}${m.ids.length ? ' · ' + esc(pldEtapa(m.fluxo, m.ids[0]).nome) : ''}</div>${it.como ? `<div class="mini"><b>Como:</b> ${esc(it.como)}</div>` : ''}</td>
        <td>${fdA(it.inicio)} a ${fdA(it.fim)}${x._dv?.valor != null ? `<div class="mini">valor estimado ${rs(x._dv.valor)}</div>` : ''}</td>
        <td class="n">${plFmt(it.qtd, un)} ${esc(un)}${x._parte ? `<div class="mini">parte de ${esc(emp)} (÷ ${x._parte}${outras.length ? ' · com ' + esc(outras.join(', ')) : ''})</div>` : outras.length ? `<div class="mini">com ${esc(outras.join(', '))}</div>` : ''}</td>
        <td class="n">${plFmt(x.realAc, un)} ${esc(un)}</td><td class="n">${nf(x.pctReal * 100, 0)}% / ${nf(x.pctPlan * 100, 0)}%</td><td class="n">${plFmt(x.falta, un)}</td>
        <td><span class="sel st-${esc(PL_COR_STATUS[x.status] || 'pendente')}">${esc(x.status)}</span></td></tr>`;
    }).join('');
    return `<div class="emp-bloco"><div class="emp-cab"><span class="emp grande-emp">${esc(emp)}</span><span class="mini">${ci.length} serviço(s) · realizado <b>${nf(pctR, 0)}%</b> × planejado ${nf(pctP, 0)}% · ${concl} concluído(s)${atras ? ` · <b class="ruim-t">${atras} atrasado(s)</b>` : ''}</span></div>
      <div class="rolagem"><table class="tab"><thead><tr><th>Serviço <span class="mini">(How)</span></th><th>Período <span class="mini">(When)</span></th><th class="n">Quantidade</th><th class="n">Executado</th><th class="n">Real / previsto</th><th class="n">Falta</th><th>Situação</th></tr></thead><tbody>${linhas}</tbody></table></div></div>`;
  }).join('');
  return `<section class="por-empresa"><h2>Serviços por empresa</h2><p class="nota">Cada serviço do plano aparece sob a(s) empresa(s) escolhida(s) para executá-lo (campo Who do 5W2H). Serviço feito por mais de uma empresa mostra a parte de cada uma.</p>${blocos}</section>`;
}
function pldCartaoAtividade(x, c, etapas) {
  const it = x.it, un = it.unidade, stCls = PL_COR_STATUS[x.status] || 'pendente';
  return `<div class="atv">
    <div class="atv-cab"><div><b>${esc(it.atividade)}</b><div class="mini">${esc(cap(it.frente))} · ${fdA(it.inicio)} a ${fdA(it.fim)} · ${plFmt(it.qtd, un)} ${esc(un)} · meta ${plFmtTaxa(x.meta)} ${esc(un)}/dia</div><div class="emp-linha">Empresa: ${pldChipsEmp(x)}</div></div>
      <span class="sel st-${esc(stCls)}">${esc(x.status)}</span></div>
    <div class="barra"><span class="plan" style="width:${nf(x.pctPlan * 100, 0)}%"></span><span class="real st-${esc(stCls)}" style="width:${nf(x.pctReal * 100, 0)}%"></span></div>
    ${it.o_que || it.por_que || it.como ? `<table class="w5"><tr>${it.o_que ? `<th>O quê</th><td>${esc(it.o_que)}</td>` : ''}${it.por_que ? `<th>Por quê</th><td>${esc(it.por_que)}</td>` : ''}</tr>
      <tr>${it.onde ? `<th>Onde</th><td>${esc(it.onde)}</td>` : ''}${it.como ? `<th>Como</th><td>${esc(it.como)}</td>` : ''}</tr></table>` : ''}
    ${pldDivisaoEmpresas(x)}
    ${pldFluxoAtividade(x, c)}
  </div>`;
}
// Atividade com 2 ou mais empresas: quanto, quando e como cada uma executa (produção, financeiro, When e How do 5W2H)
function pldDivisaoEmpresas(x) {
  const it = x.it, d = it.divisao;
  if (!Array.isArray(d) || d.length < 2) return '';
  const un = it.unidade;
  return `<table class="tab"><thead><tr><th>Empresa</th><th>Produção</th><th>Valor estimado</th><th>Quando (When)</th><th>Como (How)</th></tr></thead><tbody>${d.map(e => `<tr><td><b>${esc(e.empresa)}</b></td><td>${plFmt(e.qtd, un)} ${esc(un)}</td><td>${e.valor != null ? rs(e.valor) : '—'}</td><td>${fdA(e.inicio || it.inicio)} a ${fdA(e.fim || it.fim)}</td><td>${esc(e.como || '—')}</td></tr>`).join('')}</tbody></table>`;
}

function pldBlocoPortao(fluxo, e, indice, c) {
  const g = PLD_PORTOES.find(q => q.k === PLD_ETAPA_PORTAO[e.id]), st = pldStatusPortao(fluxo, g.k, c), ordem = PLD_PORTOES.map(q => q.k);
  const plano = pldFluxoDoPlano(c)[fluxo], i = indice - 1;
  const ls = c.itens.filter(x => pldEtapasDe(x).fluxo === fluxo && pldPortoesDe(x).some(q => q.k === g.k))
    .sort((a, b2) => a.it.inicio.localeCompare(b2.it.inicio) || a.it.atividade.localeCompare(b2.it.atividade));
  const sim = g.k === 'material' ? 'Pergunta seguinte: ' + esc(PLD_PORTOES[1].rot) : g.k === 'descarga' ? 'Libera a atividade' + (fluxo === 'galpao' && plano.some(q => q.id === 'g7') ? ' (após o checklist, pergunta do checklist)' : '') : 'Libera a cobertura';
  const linhas = ls.map(x => {
    const r = pldPortaoR(x, g.k), rg = x.it.portoes?.[g.k], ant = pldPortoesDe(x).filter(q => ordem.indexOf(q.k) < ordem.indexOf(g.k)).every(q => pldPortaoR(x, q.k) === 'sim');
    let res, efeito = '';
    if (x.status === 'CONCLUÍDO') res = '<span class="sel ok">concluída</span>';
    else if (!ant) res = '<span class="sel nd">aguarda etapa anterior</span>';
    else if (r === 'sim') res = '<span class="sel ok">sim — prossegue</span>';
    else if (r === 'nao') { res = '<span class="sel ruim">não — retorna</span>'; efeito = pldBloqueioCurto(x, pldPortaoEstado(x), c); }
    else res = '<span class="sel pend">a confirmar</span>';
    return `<tr><td><b>${esc(x.it.atividade)}</b><div class="mini">${esc(cap(x.it.frente))}</div></td><td>${fdA(x.it.inicio)}</td><td>${res}</td>
      <td class="mini">${rg?.em ? esc(fdA(rg.em.slice(0, 10))) + ' ' + esc(rg.em.slice(11)) + (rg.por ? ' · ' + esc(rg.por) : '') : '—'}</td><td class="mini">${efeito ? esc(efeito) : '—'}</td></tr>`;
  }).join('');
  return `<section class="etapa" id="${esc(fluxo + '-' + e.id)}">
    <div class="etapa-cab"><span class="num">${indice}</span><h3>${esc(e.nome)}</h3><span class="sel ${st.cls}">${st.rot}</span></div>
    ${pldFluxogramaEtapa(e, plano, i, { pergunta: esc(g.rot), sim, nao: 'NÃO · retorna' })}
    ${ls.length ? `<div class="rolagem"><table class="tab"><thead><tr><th>Atividade</th><th>Início previsto</th><th>Resposta</th><th>Registro</th><th>Efeito</th></tr></thead><tbody>${linhas}</tbody></table></div>` : ''}
  </section>`;
}
function pldBlocoEtapa(fluxo, e, indice, c, itensEtapa) {
  if (PLD_ETAPA_PORTAO[e.id]) return pldBlocoPortao(fluxo, e, indice, c);
  const st = pldStatusEtapa(itensEtapa), plano = pldFluxoDoPlano(c)[fluxo];
  const casos = itensEtapa.map(x => pldCartaoAtividade(x, c, []));
  return `<section class="etapa" id="${esc(fluxo + '-' + e.id)}">
    <div class="etapa-cab"><span class="num">${indice}</span><h3>${esc(e.nome)}</h3><span class="sel ${st.cls}">${st.rot}</span></div>
    ${itensEtapa.length ? `<div class="emp-linha">Empresa(s) nesta etapa: ${[...new Set(itensEtapa.flatMap(pldEmpresas))].map(n => `<span class="emp">${esc(n)}</span> <span class="mini">${itensEtapa.filter(x => pldEmpresas(x).includes(n)).map(x => esc(x.it.atividade)).join(', ')}</span>`).join(' · ')}</div>` : ''}
    ${pldFluxogramaEtapa(e, plano, indice - 1, {})}
    ${casos.join('')}
  </section>`;
}

// O fluxo padrão (PLD_FLUXOS) é só a fonte de dados. O fluxo do plano é montado a partir das atividades escolhidas no 5W2H:
// entram as etapas que têm atividade no plano (na ordem do fluxo padrão) e as perguntas de liberação que valem para elas.
// Etapas do fluxo padrão sem atividade no plano não aparecem; fluxo sem nenhuma atividade identificada também não.
function pldFluxoDoPlano(c) {
  const r = {};
  ['galpao', 'anexo'].forEach(fluxo => {
    const itens = c.itens.filter(x => pldEtapasDe(x).fluxo === fluxo);
    if (!itens.some(x => pldEtapasDe(x).ids.length)) return;
    const usadas = new Set();
    itens.forEach(x => pldEtapasDe(x).ids.forEach(id => usadas.add(id)));
    r[fluxo] = PLD_FLUXOS[fluxo].etapas.filter(e => {
      const k = PLD_ETAPA_PORTAO[e.id];
      return k ? itens.some(x => pldPortoesDe(x).some(g => g.k === k)) : usadas.has(e.id);
    });
  });
  return r;
}
function pldFluxoVisual(c) {
  const plano = pldFluxoDoPlano(c);
  // atraso (dias úteis) que a etapa passa adiante: o maior entre suas atividades; nas etapas de portão, o bloqueio das atividades que retornam a ela
  const atrasoEtapa = (fluxo, e) => {
    const k = PLD_ETAPA_PORTAO[e.id];
    const ls = c.itens.filter(x => { const m = pldEtapasDe(x); return m.fluxo === fluxo && (k ? pldPortaoEstado(x).estado === 'retorna' && pldPortaoEstado(x).g.k === k : m.ids.includes(e.id)); });
    return Math.max(0, ...ls.map(x => pldAtraso(x, c.base).dias || 0));
  };
  const bloco = fluxo => {
    const et = plano[fluxo];
    if (!et) return '';
    const lay = pldLayout(fluxo, et.map(e => e.id)), pos = id => { const k = et.findIndex(e => e.id === id); return { e: et[k], k }; };
    const caixa = ({ e, k }, prox) => {
      const itens = c.itens.filter(x => { const m = pldEtapasDe(x); return m.fluxo === fluxo && m.ids.includes(e.id); });
      const st = PLD_ETAPA_PORTAO[e.id] ? pldStatusPortao(fluxo, PLD_ETAPA_PORTAO[e.id], c) : pldStatusEtapa(itens), d = atrasoEtapa(fluxo, e);
      const cls = { ok: 'vd', alerta: 'am', ruim: 'vm', pend: 'cz', nd: 'cz' }[st.cls] || 'cz';
      return `<div class="fc-col"><a href="#${esc(fluxo + '-' + e.id)}" class="fc-no ${cls} fc-link"><b>${k + 1} · ${esc(e.nome)}</b><span>${st.rot}</span></a>
        ${d > 0 ? `${pldSetaV('', 'ruim')}${pldNo('vm fc-peq', `+${d} d.u.`, prox ? 'empurra ' + esc(prox.nome) : 'atrasa a entrega')}` : ''}</div>`;
    };
    const cadeia = lay.main.map((id, i) => caixa(pos(id), lay.main[i + 1] ? pos(lay.main[i + 1]).e : null) + (i < lay.main.length - 1 ? pldSeta() : '')).join('');
    // ramos independentes: o que entra (de onde dependem) › etapas do ramo em sequência › o que liberam na cadeia principal
    const ramoHtml = lay.grupos.map(g => {
      const soMaterial = g.entradas.every(id => id === 'g1' || id === 'g2' || id === 'a1' || id === 'a2');
      const nomes = g.entradas.map(id => pldEtapa(fluxo, id).nome).join(' + ') || 'início';
      return `<div class="fc-linha fc-cascata" style="margin-top:10px"><span class="mini"><b>↔ Ramo independente</b> (${soMaterial ? 'depende só de chegada e descarga' : 'depende de ' + esc(nomes)}):</span>`
        + g.entradas.map(id => caixa(pos(id)) + pldSeta()).join('') + g.ids.map((id, n) => caixa(pos(id), g.ids[n + 1] ? pos(g.ids[n + 1]).e : pos(g.saidas[0] || id).e) + (n < g.ids.length - 1 ? pldSeta() : '')).join('')
        + g.saidas.map(id => pldSeta('libera') + `<div class="fc-col"><a href="#${esc(fluxo + '-' + id)}" class="fc-no cz fc-link"><b>${pos(id).k + 1} · ${esc(pos(id).e.nome)}</b></a></div>`).join('') + '</div>';
    }).join('');
    return `<div class="fluxo-linha"><h4>${esc(PLD_FLUXOS[fluxo].nome)} · ${c.itens.filter(x => pldEtapasDe(x).fluxo === fluxo).length} atividade(s) do plano</h4><div class="fc-linha fc-cascata">${cadeia}</div>${ramoHtml}</div>`;
  };
  return bloco('galpao') + bloco('anexo');
}

function pldBloqueios(c) {
  // causa-raiz: atividades que RETORNAM a Chegada de material / Descarregamento / Checklist (etapas mais a montante do fluxo)
  const l = c.itens.map(x => ({ x, est: pldPortaoEstado(x) })).filter(o => o.est.estado === 'retorna');
  if (!l.length) return '';
  return `<div class="alerta-box"><b>Atividades bloqueadas (retornam no fluxo):</b><ul>${l.map(({ x, est }) => { const d = pldBloqueioDias(x, est, c.baseRef); return `<li><b>${esc(x.it.atividade)}</b> — ${esc(est.g.nao.replace(/^Retorna para /, 'retorna para '))}${d ? ` (${d} dia(s) útil(eis) de bloqueio sobre o início previsto)` : ''}</li>`; }).join('')}</ul>Resolver primeiro: o que está nestas etapas segura todas as seguintes.</div>`;
}
function pldGargalo(c) {
  // causa-raiz: na cadeia principal de cada fluxo, a atividade atrasada mais a montante (as etapas seguintes só se recuperam depois dela);
  // atividades atrasadas fora da cadeia principal (ramos independentes) têm alerta próprio e só afetam o que o ramo libera
  const plano = pldFluxoDoPlano(c);
  return ['galpao', 'anexo'].map(fluxo => {
    if (!plano[fluxo]) return '';
    const lay = pldLayout(fluxo, plano[fluxo].map(e => e.id));
    const atras = c.itens.filter(x => x.status === 'ATRASADO').map(x => ({ x, m: pldEtapasDe(x) })).filter(o => o.m.fluxo === fluxo && o.m.ids.length);
    const principal = atras.filter(o => o.m.ids.some(id => lay.main.includes(id))), ramos = atras.filter(o => !o.m.ids.some(id => lay.main.includes(id)));
    const idx = o => Math.min(...o.m.ids.map(id => PLD_ORDEM[fluxo].indexOf(id)));
    principal.sort((a, b) => idx(a) - idx(b));
    let h = '';
    if (principal.length) {
      const o = principal[0], a = pldAtraso(o.x, c.base);
      h += `<div class="alerta-box"><b>Gargalo atual — ${esc(PLD_FLUXOS[fluxo].nome)}:</b> ${esc(o.x.it.atividade)} (etapa “${esc(pldEtapa(fluxo, o.m.ids[0]).nome)}”)${a.dias ? `, projeção de ${a.dias} dia(s) útil(eis) de atraso` : ''}. As etapas seguintes só recuperam se esta for destravada primeiro.</div>`;
    }
    return h + ramos.map(o => `<div class="alerta-box"><b>Ramo independente atrasado:</b> ${esc(o.x.it.atividade)}. Não trava a cadeia principal; atrasa apenas ${pldSucessoras(c, o.x).map(s => esc(s.y.it.atividade)).slice(0, 4).join(', ') || 'a própria sequência do ramo'}.</div>`).join('');
  }).join('');
}

async function plDocHtml(pl) { return plGanttVisualHtml(pl, false); }

const PLD_CSS = `
:root{--fg:#1b2330;--fg2:#5b6472;--bg:#f4f6fa;--card:#fff;--bd:#d9dee7;--ac:#1d4ed8;--ok:#15803d;--al:#b45309;--ru:#b91c1c;--pe:#64748b}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.5 system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;padding:24px;max-width:1100px;margin:auto}
h1{font-size:26px;margin:4px 0}h2{font-size:19px;margin:28px 0 10px;border-bottom:2px solid var(--ac);padding-bottom:4px}h2.grande{margin-top:36px}h3{margin:0;font-size:17px}h4{margin:10px 0 3px;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--fg2)}
p{margin:4px 0}.mini{font-size:12px;color:var(--fg2)}.nota{color:var(--fg2);font-size:13px}.sub{color:var(--fg2)}
.topo-acoes{text-align:right;margin-bottom:8px}.topo-acoes button{padding:8px 14px;border:1px solid var(--ac);background:var(--ac);color:#fff;border-radius:8px;font-size:14px;cursor:pointer}
.capa,.etapa,section>.rolagem,.alerta-box{background:var(--card);border:1px solid var(--bd);border-radius:10px}.capa{padding:18px 20px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:12px 0}.tiles div{background:var(--bg);border:1px solid var(--bd);border-radius:8px;padding:8px 10px}.tiles span{display:block;font-size:12px;color:var(--fg2)}.tiles b{font-size:20px}
.parecer{margin:8px 0;font-size:15px}.obj{margin:6px 0}.ruim-t{color:var(--ru)}
.alerta-box{border-left:5px solid var(--ru);padding:10px 14px;margin:10px 0;background:#fef2f2}
.emp{display:inline-block;background:#e0e7ff;color:#3730a3;border-radius:999px;padding:1px 9px;font-size:11px;font-weight:700;margin:0 3px 2px 0;white-space:nowrap}.grande-emp{font-size:14px;padding:3px 14px}.emp-linha{margin:4px 0;font-size:12.5px;color:var(--fg2)}.emp-bloco{margin:14px 0;break-inside:avoid-page}.emp-cab{display:flex;align-items:center;gap:12px;margin-bottom:6px;flex-wrap:wrap}.por-empresa .rolagem{background:var(--card);border:1px solid var(--bd);border-radius:10px}
.fluxo-linha{margin:10px 0}.chips{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.chip{display:inline-flex;flex-direction:column;border-radius:8px;padding:5px 9px;font-size:12px;font-weight:600;text-decoration:none;color:#fff;min-width:96px;max-width:140px;position:relative}.chip span{font-size:10px;opacity:.85}.chip small{font-weight:400;font-size:10px;opacity:.9}
.chip.ok{background:var(--ok)}.chip.alerta{background:var(--al)}.chip.ruim{background:var(--ru)}.chip.pend{background:#475569}.chip.nd{background:#94a3b8}
.seta{color:var(--fg2);font-style:normal;font-size:18px}.legenda{margin-top:8px;font-size:12px;color:var(--fg2);display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.legenda .chip{min-width:14px;width:14px;height:14px;padding:0;border-radius:3px}.lin{display:inline-block;width:26px;height:0;border-top:3px solid}.lin.plan{border-color:#1d4ed8;border-top-style:dashed}.lin.real{border-color:#15803d}.lin.proj{border-color:#d97706;border-top-style:dotted}
.sel{display:inline-block;border-radius:999px;padding:2px 10px;font-size:11px;font-weight:700;color:#fff;background:var(--pe);white-space:nowrap}.sel.ok,.sel.st-verde{background:var(--ok)}.sel.alerta,.sel.st-amarelo{background:var(--al)}.sel.ruim,.sel.st-vermelho{background:var(--ru)}.sel.st-pendente,.sel.pend{background:#475569}.sel.nd{background:#94a3b8}
.tab{width:100%;border-collapse:collapse;font-size:12.5px}.tab th,.tab td{border-bottom:1px solid var(--bd);padding:6px 8px;text-align:left;vertical-align:top}.tab th{background:var(--bg);font-size:11px;text-transform:uppercase;color:var(--fg2)}.tab .n{text-align:right;white-space:nowrap}.rolagem{overflow-x:auto}
.etapa{padding:14px 16px;margin:12px 0;break-inside:avoid-page}.etapa-cab{display:flex;align-items:center;gap:10px;margin-bottom:6px}.num{background:var(--ac);color:#fff;border-radius:50%;width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;font-weight:700}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}.impacto{background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:6px 12px}.impacto h4{color:#9a3412}ul{margin:4px 0;padding-left:18px}li{margin:2px 0}
.atv{border:1px solid var(--bd);border-left:4px solid var(--ac);border-radius:8px;padding:10px 12px;margin:10px 0;background:#fbfcfe}.atv-cab{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}
.barra{position:relative;height:10px;background:#e5e9f0;border-radius:6px;margin:8px 0 2px;overflow:hidden}.barra span{position:absolute;left:0;top:0;height:100%}.barra .plan{background:#bfdbfe}.barra .real{height:50%;top:25%;border-radius:6px}.barra .real.st-verde{background:var(--ok)}.barra .real.st-amarelo{background:var(--al)}.barra .real.st-vermelho{background:var(--ru)}.barra .real.st-pendente{background:var(--pe)}
.w5{width:100%;border-collapse:collapse;margin:6px 0;font-size:12.5px}.w5 th{text-align:left;color:var(--fg2);width:70px;vertical-align:top;padding:2px 6px 2px 0}.w5 td{padding:2px 12px 2px 0;vertical-align:top}
.sit,.casc{border-radius:6px;padding:7px 10px;margin-top:6px}.sit.ok{background:#f0fdf4}.sit.alerta{background:#fffbeb}.sit.ruim{background:#fef2f2}.sit.pend{background:#f1f5f9}.casc{background:#eff6ff}
.fc{margin:8px 0;padding:10px;background:#fbfcfe;border:1px solid var(--bd);border-radius:10px;break-inside:avoid}
.fc-linha{display:flex;align-items:center;gap:4px}.fc-wrap{flex-wrap:wrap;align-items:stretch}.fc-baixo{margin-top:8px;padding-left:24px}
.fc-no{border-radius:10px;padding:7px 10px;border:2px solid;background:#fff;font-size:12px;line-height:1.3;min-width:120px;max-width:260px}.fc-no b{display:block;font-size:12px}.fc-no span{display:block;color:var(--fg2);font-size:11.5px}
.fc-principal{max-width:300px}.fc-peq{font-size:11px;min-width:110px;max-width:150px}.fc-link{text-decoration:none;color:inherit;display:block}
.fc-no.az{border-color:#1d4ed8;background:#eff6ff}.fc-no.vd{border-color:#15803d;background:#f0fdf4}.fc-no.vm{border-color:#b91c1c;background:#fef2f2}.fc-no.am{border-color:#b45309;background:#fffbeb}.fc-no.cz{border-color:#94a3b8;background:#f1f5f9}
.fc-dec{width:150px;height:92px;flex:none;position:relative;font-weight:700;font-size:12px;text-align:center}.fc-dec svg{position:absolute;inset:0;width:100%;height:100%}
.fc-dec span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:0 30px}
.fc-seta,.fc-setav{color:#64748b;text-align:center;line-height:1;flex:none}.fc-seta i{font-style:normal;font-size:18px}.fc-seta small,.fc-setav small{display:block;font-size:10px;font-weight:700}
.fc-seta.ok small{color:var(--ok)}.fc-seta.ruim,.fc-setav.ruim{color:var(--ru)}.fc-seta.apagada{opacity:.35}
.fc-setav{margin:4px 0 4px 20px;text-align:left}.fc-setav i{font-style:normal;font-size:18px}.fc-setav small{display:inline;margin-left:6px}
.fc-rot{font-size:10.5px;font-weight:700;letter-spacing:.06em;color:var(--fg2);margin:4px 0 3px 4px}
.fc-cascata{align-items:flex-start;flex-wrap:wrap;row-gap:10px}.fc-col{display:flex;flex-direction:column;align-items:flex-start}.fc-col .fc-setav{margin-left:40px}
.fc-atv{background:#fff}
.pergunta{background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:8px 12px;margin:6px 0 8px}.lib{margin-top:6px;padding:6px 10px;border:1px dashed var(--bd);border-radius:6px;background:#fff}.lib-ruim{color:var(--ru);margin-top:4px}
.pt{display:inline-block;border-radius:6px;padding:1px 8px;font-size:12px;font-weight:600}.pt.ok{background:#dcfce7;color:#166534}.pt.ruim{background:#fee2e2;color:#991b1b}.pt.pend{background:#e2e8f0;color:#475569}.pt small{font-weight:400}
.alerta-box ul{margin:4px 0}
.apoio{background:#f1f5f9;border-radius:6px;padding:8px 10px;color:var(--fg2);margin-top:8px}.geral li{margin:5px 0}.fluxo-titulo{margin-top:26px;color:var(--ac)}
footer{margin:28px 0 8px;font-size:12px;color:var(--fg2)}
@media(max-width:760px){body{padding:12px}.cols{grid-template-columns:1fr}}
@media print{body{background:#fff;padding:0;max-width:none}.topo-acoes{display:none}.etapa,.atv{break-inside:avoid}.capa,.etapa{border-color:#bbb}a{color:inherit}.chip{-webkit-print-color-adjust:exact;print-color-adjust:exact}.sel,.barra span,.num,.impacto,.sit,.casc,.alerta-box{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;


const PLDC_FECH_DEP={pre:[],sup:[],inst:['pre','sup'],alin:['inst'],telha:['alin'],estrutura:['pre','sup']};
function pldcFechamento(x){
  const it=x.it||{},a=x.ativ?.it?._bmAt||{};
  const local=ganNorm([it.frente,it.atividade,a.item_desc,a.atividade].filter(Boolean).join(' '));
  if(!/FECH(?:AMENTO)?[.\s-]*LATERAL|LATERAL.*FECH/.test(local))return '';
  const nome=ganNorm([it.atividade,a.atividade].filter(Boolean).join(' '));
  if(/TELHA/.test(nome))return 'telha';
  if(/ALINH|PRUMO/.test(nome)&&/TERCA/.test(nome))return 'alin';
  if(/PRE[ .-]*MONT/.test(nome)&&/TERCA/.test(nome))return 'pre';
  if(/SUPORTE/.test(nome))return 'sup';
  if(/TERCA/.test(nome)&&!/ESTRUTURA/.test(nome))return 'inst';
  return 'estrutura';
}
function pldcFechAnteriores(id){
  const vistos=new Set(),fila=[...(PLDC_FECH_DEP[id]||[])];
  while(fila.length){const d=fila.shift();if(vistos.has(d))continue;vistos.add(d);fila.push(...(PLDC_FECH_DEP[d]||[]));}
  return vistos;
}
function pldcSucessoras(c,x){
  const tipo=pldcFechamento(x);
  if(tipo)return c.itens.filter(y=>y!==x&&ganNorm(y.it.frente)===ganNorm(x.it.frente)).filter(y=>{
    const outro=pldcFechamento(y);
    return outro&&((tipo==='estrutura'&&outro==='telha')||pldcFechAnteriores(outro).has(tipo));
  });
  return pldSucessoras(c,x).map(s=>s.y);
}
function pldcPremissa(x){
  const tipo=pldcFechamento(x),frases={
    pre:'Preparar e conferir os conjuntos de terças por trecho antes da instalação.',
    sup:'Posicionar e conferir os suportes antes da instalação das terças do trecho.',
    inst:'Concluir a pré-montagem das terças e a instalação dos suportes do mesmo trecho antes de instalar as terças.',
    alin:'Concluir a instalação das terças do trecho antes de alinhar e conferir o conjunto.',
    telha:'Concluir e conferir o alinhamento das terças do trecho antes de instalar as telhas do fechamento lateral.',
    estrutura:'Executar por trecho: pré-montagem das terças e instalação dos suportes, instalação das terças e alinhamento antes do telhamento lateral.'
  };
  if(tipo)return frases[tipo];
  const e=pldEtapasDe(x),antes=[...new Set(e.ids.flatMap(id=>pldDeps(e.fluxo,id)))].map(id=>pldEtapa(e.fluxo,id)?.nome).filter(Boolean);
  return antes.length?'Concluir e conferir, no mesmo trecho, as etapas antecedentes: '+antes.join('; ')+'.':
    'Executar conforme o projeto e a sequência do trecho, com conferência das interfaces pela gestão da obra.';
}
function pldcAcao(x){
  const t=pldcFechamento(x),acoes={
    pre:'Pré-montar os conjuntos de terças, identificados por trecho e conforme o projeto.',
    sup:'Instalar os suportes das terças nas posições de projeto, conferindo locação e fixação.',
    inst:'Instalar e fixar as terças nos suportes, conforme o projeto do trecho.',
    alin:'Alinhar e conferir as terças e suas interfaces para a instalação das telhas.',
    telha:'Instalar e fixar as telhas do fechamento lateral, conferindo alinhamento, sobreposições e acabamento.',
    estrutura:'Executar a estrutura do fechamento lateral por trecho, com suportes, terças e conferência do alinhamento.'
  };
  return acoes[t]||'Executar '+x.it.atividade+' no local e na quantidade planejados, conforme o projeto e a sequência executiva.';
}
function pldcImpacto(c,x){
  const nomes=[...new Set(pldcSucessoras(c,x).map(y=>y.it.atividade))];
  if(nomes.length)return 'Se esta atividade não for concluída no prazo planejado, poderá ser necessário reprogramar '+nomes.join('; ')+', com reflexo na conclusão do trecho.';
  const tipo=pldcFechamento(x);
  if(tipo&&tipo!=='telha')return 'Se esta atividade não for concluída no prazo planejado, a sequência de instalação e alinhamento das terças e o telhamento lateral do trecho poderão precisar de reprogramação.';
  return 'Se esta atividade não for concluída no prazo planejado, sua entrega e a conclusão das interfaces do trecho poderão precisar de reprogramação.';
}

function pldcOrdem(x){
  const tipo=pldcFechamento(x),fech={pre:0,sup:1,estrutura:2,inst:2,alin:3,telha:4};
  if(tipo)return fech[tipo];
  const e=pldEtapasDe(x);
  return e.ids.length?Math.min(...e.ids.map(id=>PLD_ORDEM[e.fluxo].indexOf(id))):999;
}

function pldcDados(pl){
  const vis=typeof plVistaDoPlano==='function'?plVistaDoPlano(pl):{pl,c:plCalc(pl)};
  const itens=vis.c.itens.slice().sort((a,b)=>String(a.it.frente).localeCompare(String(b.it.frente),'pt')||String(a.it.inicio).localeCompare(String(b.it.inicio))||pldcOrdem(a)-pldcOrdem(b)||String(a.it.atividade).localeCompare(String(b.it.atividade),'pt'));
  if(!itens.length)throw new Error('Este planejamento não possui atividades na visão selecionada.');
  return {pl:vis.pl,c:{...vis.c,itens},emp:vis.emp||''};
}

/** Previsão do cliente: média simples dos percentuais planejados, sem série de produção. */
function pldcDataMs(d){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(d||'')))return NaN;
  const t=Date.parse(d+'T00:00:00Z');
  return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===d?t:NaN;
}
function pldcCurvaDados(d){
  const inicio=pldcDataMs(d.pl.inicio),fim=pldcDataMs(d.pl.fim),dia=86400000;
  if(!Number.isFinite(inicio)||!Number.isFinite(fim)||fim<inicio||fim-inicio>3660*dia)throw new Error('Confira o período do planejamento para gerar a previsão.');
  const series=[];
  for(const x of d.c.itens){
    const it=x.it,q=Number(it.qtd),a=pldcDataMs(it.inicio),b=pldcDataMs(it.fim);
    if(!(q>0)||!Number.isFinite(q)||!Number.isFinite(a)||!Number.isFinite(b)||b<a)continue;
    let entradas;
    if(x.mapaPlan&&typeof x.mapaPlan.entries==='function')entradas=Array.from(x.mapaPlan.entries());
    else{
      const dias=plDias(it.inicio,it.fim),taxa=Number(x.meta)>0?Number(x.meta):q/dias.length;
      const cargas=plDistribuirTaxa(q,dias.length,taxa,plInteiro(it.unidade));
      entradas=dias.map((data,i)=>[data,cargas[i]]);
    }
    const eventos=entradas.filter(([data,v])=>Number.isFinite(pldcDataMs(data))&&Number.isFinite(Number(v))&&Number(v)>=0).map(([data,v])=>[data,Number(v)]).sort((a,b)=>a[0].localeCompare(b[0]));
    series.push({q,eventos,i:0,ac:0});
  }
  const pontos=[];
  if(series.length)for(let t=inicio;t<=fim;t+=dia){
    const data=new Date(t).toISOString().slice(0,10);
    let soma=0;
    for(const s of series){while(s.i<s.eventos.length&&s.eventos[s.i][0]<=data)s.ac+=s.eventos[s.i++][1];soma+=Math.min(1,Math.max(0,s.ac/s.q));}
    pontos.push({data,pct:100*soma/series.length});
  }
  return {pontos,atividades:series.length,total:d.c.itens.length};
}
function pldcCurvaHtml(d){
  const c=pldcCurvaDados(d);
  if(!c.pontos.length)return '<section class="pldc-previsao"><h2>Previsão de avanço das atividades</h2><p>Informe quantidades e datas planejadas nas atividades para apresentar a previsão de avanço.</p></section>';
  const W=900,H=285,L=62,R=28,T=30,B=54,n=c.pontos.length;
  const x=i=>L+(n>1?i/(n-1):.5)*(W-L-R),y=v=>H-B-v/100*(H-T-B),fmt=v=>Number(v).toFixed(2);
  const caminho=c.pontos.map((p,i)=>(i?'L':'M')+fmt(x(i))+','+fmt(y(p.pct))).join(' ');
  const area=n>1?'<path d="'+caminho+' L'+fmt(x(n-1))+','+(H-B)+' L'+L+','+(H-B)+' Z" fill="#e5effc"/>':'';
  const grade=[0,25,50,75,100].map(v=>'<line x1="'+L+'" x2="'+(W-R)+'" y1="'+fmt(y(v))+'" y2="'+fmt(y(v))+'" stroke="#dce4ef"/><text x="'+(L-12)+'" y="'+fmt(y(v)+4)+'" text-anchor="end">'+v+'%</text>').join('');
  const ids=[...new Set(Array.from({length:Math.min(6,n)},(_,i)=>Math.round(i*(n-1)/Math.max(1,Math.min(6,n)-1))))];
  const anos=new Set(c.pontos.map(p=>p.data.slice(0,4))).size>1;
  const datas=ids.map(i=>'<text x="'+fmt(x(i))+'" y="'+(H-B+23)+'" text-anchor="'+(n===1?'middle':i===0?'start':i===n-1?'end':'middle')+'">'+esc(fdA(c.pontos[i].data).slice(0,anos?10:5))+'</text>').join('');
  const ultimo=c.pontos[n-1];
  return `<section class="pldc-previsao"><div class="pldc-previsao-cab"><h2>Previsão de avanço das atividades</h2><p>Ao final do período: <b>${nf(ultimo.pct,1)}%</b></p></div>
    <p class="pldc-grafico-metodo">Tempo × percentual médio planejado. Média simples de ${nf(c.atividades)} atividade(s), pelas quantidades e metas diárias, acumulada ao fim de cada dia. Os dias sem programação mantêm o percentual.</p>
    <svg class="pldc-curva" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="pldcCurvaTitulo pldcCurvaDescricao" xmlns="http://www.w3.org/2000/svg">
      <title id="pldcCurvaTitulo">Previsão do percentual médio das atividades ao longo do período</title><desc id="pldcCurvaDescricao">De ${fdA(d.pl.inicio)} a ${fdA(d.pl.fim)}. Previsão ao final: ${nf(ultimo.pct,1)}%. Somente planejamento; média simples das atividades com quantidade e datas definidas.</desc>
      ${grade}${area}<path d="${caminho}" fill="none" stroke="#0b4f9c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${fmt(x(n-1))}" cy="${fmt(y(ultimo.pct))}" r="4" fill="#0b4f9c"/>
      <line x1="${L}" x2="${W-R}" y1="${H-B}" y2="${H-B}" stroke="#718198"/>${datas}
      <text x="${L}" y="15" class="pldc-curva-eixo">% médio planejado</text><text x="${(L+W-R)/2}" y="${H-6}" text-anchor="middle" class="pldc-curva-eixo">Tempo (datas)</text>
    </svg><p class="pldc-grafico-legenda"><span></span>Previsão planejada${c.atividades<c.total?' · calculada nas atividades com quantidade e datas definidas.':''}</p></section>`;
}
function pldcQuadroHtml(d){
  const linhas=d.c.itens.map(x=>{
    const it=x.it,m=pldEtapasDe(x),fech={pre:'Pré-montagem de terças',sup:'Instalação dos suportes',inst:'Instalação das terças',alin:'Alinhamento das terças',telha:'Telhas do fechamento lateral',estrutura:'Estrutura do fechamento lateral'};
    const etapa=fech[pldcFechamento(x)]||(m.ids.length?pldEtapa(m.fluxo,m.ids[0])?.nome:'');
    const empresas=d.emp?[d.emp]:pldEmpresas(x);
    const fim=Object.prototype.hasOwnProperty.call(x,'terminaMeta')?x.terminaMeta:it.fim;
    return `<tr><td>${esc(etapa||'—')}</td><td><b>${esc(it.atividade)}</b><small>${esc(cap(it.frente))}</small></td><td>${empresas.map(esc).join(' · ')||'—'}</td><td>${fdA(it.inicio)} a ${fdA(it.fim)}</td><td class="pldc-num">${Number.isFinite(Number(it.qtd))?plFmt(Number(it.qtd),it.unidade):'—'} ${esc(it.unidade||'un')}</td><td>${fim?fdA(fim):'—'}</td><td>${it.pessoas == null || it.pessoas === '' ? 'Não informado' : nf(Number(it.pessoas),0)}</td></tr>`;
  }).join('');
  return `<section class="pldc-quadro"><h2>Quadro das atividades</h2><div class="pldc-quadro-rolagem"><table><thead><tr><th>Etapa do fluxo</th><th>Atividade</th><th>Empresa(s)</th><th>Período planejado</th><th class="pldc-num">Quantidade</th><th>Término previsto</th><th>Pessoas/dia</th></tr></thead><tbody>${linhas}</tbody></table></div></section>`;
}

const PLDC_CSS=`<style>
.pldc-resumo{display:flex;gap:12px;flex-wrap:wrap;margin:12px 0}.pldc-resumo>div{flex:1;min-width:130px;padding:10px 12px;background:#f1f5f9;border-left:4px solid #0b4f9c}.pldc-resumo small{display:block;font-size:10px;color:#51606f}.pldc-resumo b{font-size:14px;color:#0a2c57}
.pldc-premissas{padding:12px 15px;background:#f1f5f9;border-left:4px solid #0b4f9c;margin:14px 0;break-inside:avoid}.pldc-premissas p{margin:5px 0}.pldc-seq{font-weight:700;line-height:1.7;color:#0a2c57}
.pldc-atividade{border:1px solid #d8e1ee;border-radius:8px;margin:12px 0;break-inside:avoid;page-break-inside:avoid;overflow:hidden}.pldc-atividade header{background:#edf3fb;padding:10px 12px;border-bottom:1px solid #d8e1ee}.pldc-atividade header b{font-size:13px;color:#0a2c57}.pldc-atividade header p{margin:4px 0 0;font-size:10.5px}
.pldc-atividade dl{margin:0;padding:8px 12px}.pldc-atividade dt{font-weight:700;color:#0a2c57;font-size:10px;text-transform:uppercase;margin-top:7px}.pldc-atividade dd{margin:3px 0 8px;line-height:1.5}.pldc-fecho{font-size:10px;color:#51606f;margin-top:15px}

.pldc-previsao{border:1px solid #d8e1ee;border-radius:8px;padding:13px 15px;margin:18px 0;break-inside:avoid;page-break-inside:avoid;background:#fff}.pldc-previsao-cab{display:flex;align-items:baseline;justify-content:space-between;gap:8px 18px;flex-wrap:wrap}.pldc-previsao h2{margin:0;font-size:16px}.pldc-previsao-cab p{margin:0;font-size:11px;color:#51606f}.pldc-previsao-cab b{color:#0a2c57;font-size:15px}.pldc-grafico-metodo{font-size:10px;color:#51606f;margin:7px 0}.pldc-curva{display:block;width:100%;height:auto;max-height:300px;overflow:visible}.pldc-curva text{font:13px Arial,sans-serif;fill:#51606f}.pldc-curva .pldc-curva-eixo{font-size:12px;font-weight:700}.pldc-grafico-legenda{display:flex;align-items:center;gap:7px;font-size:10px;margin:0;color:#51606f}.pldc-grafico-legenda span{width:24px;border-top:3px solid #0b4f9c}
.pldc-quadro{margin:20px 0;break-inside:avoid-page;page-break-inside:avoid}.pldc-quadro-rolagem{overflow-x:auto}.pldc-quadro table{width:100%;border-collapse:collapse;font-size:10px}.pldc-quadro th{background:#edf3fb;color:#0a2c57;text-align:left;font-size:9px;padding:8px 7px}.pldc-quadro td{padding:8px 7px;border-bottom:1px solid #d8e1ee;vertical-align:top}.pldc-quadro td small{display:block;font-size:9px;color:#51606f;margin-top:3px}.pldc-quadro tbody tr:nth-child(even){background:#f8fafc}.pldc-quadro .pldc-num{text-align:right;white-space:nowrap}
@media print{.pldc-quadro-rolagem{overflow:visible}.pldc-quadro thead{display:table-header-group}.pldc-quadro tr{break-inside:avoid;page-break-inside:avoid}.pldc-previsao{print-color-adjust:exact;-webkit-print-color-adjust:exact}.pldc-curva{max-height:none}}
</style>`;
async function plDocClienteHtml(pl) { return plGanttVisualHtml(pl, true); }
async function plBaixarDocCliente(pl){
  const html=await plDocClienteHtml(pl),nome='cronograma-cliente-'+String(pl.nome||'plano').replace(/[^\w-]+/g,'_')+'-'+plBase()+'.html';
  reAbrirPrevia(html,nome,'Cronograma — cliente · '+(pl.nome||''));
}

// ---------------------------------------------------------------- aba "Liberação do fluxo" (perguntas sim/não por atividade)
function plLiberacao(pl, c, box) {
  const m = x => pldEtapasDe(x), ord = x => (m(x).fluxo === 'galpao' ? 0 : 1000) + (m(x).ids.length ? PLD_ORDEM[m(x).fluxo].indexOf(m(x).ids[0]) : 99);
  const linhas = c.itens.slice().sort((a, b2) => ord(a) - ord(b2) || a.it.inicio.localeCompare(b2.it.inicio)).map(x => {
    const est = pldPortaoEstado(x), lista = pldPortoesDe(x), e0 = m(x).ids.length ? pldEtapa(m(x).fluxo, m(x).ids[0]).nome : '—';
    const cel = g => {
      if (!lista.some(q => q.k === g.k)) return '<td class="pl-lib-na">—</td>';
      const r = pldPortaoR(x, g.k), rg = x.it.portoes?.[g.k], libera = x.status === 'CONCLUÍDO' || lista.filter(q => PLD_PORTOES.indexOf(q) < PLD_PORTOES.indexOf(g)).every(q => pldPortaoR(x, q.k) === 'sim');
      if (x.status === 'CONCLUÍDO') return '<td class="pl-lib-na">concluída</td>';
      if (!libera) return '<td class="pl-lib-na">aguarda a pergunta anterior</td>';
      const bt = (v, rot) => `<button class="btn pl-lib-bt ${r === v ? (v === 'sim' ? 'sim' : 'nao') : ''}" data-pl-lib="${esc(x.it.chave)}" data-g="${g.k}" data-r="${v}" title="${r === v ? 'Clique para limpar a resposta' : ''}">${rot}</button>`;
      return `<td class="pl-lib-cel">${bt('sim', 'Sim')}${bt('nao', 'Não')}${r === 'nao' ? `<label class="nota">chega em <input type="date" data-pl-lib-prev="${esc(x.it.chave)}" data-g="${g.k}" value="${esc(rg?.prev || '')}"></label>` : ''}
        ${rg?.em ? `<div class="nota">${esc(fdA(rg.em.slice(0, 10)))} ${esc(rg.em.slice(11))}${rg.por ? ' · ' + esc(rg.por) : ''}</div>` : ''}</td>`;
    };
    return `<tr><td><b>${esc(x.it.atividade)}</b><div class="nota">${esc(cap(x.it.frente))} · início previsto ${fdA(x.it.inicio)}</div></td><td>${esc(e0)}</td>${PLD_PORTOES.map(cel).join('')}
      <td><span class="farol f-${est.cls === 'ok' ? 'verde' : est.cls === 'ruim' ? 'vermelho' : 'pendente'}">${esc(est.rot)}</span>${est.estado === 'retorna' ? `<div class="nota valor-neg">${esc(est.etapa.nome)}</div>` : ''}</td></tr>`;
  }).join('');
  const n = { retorna: 0, pendente: 0, liberada: 0 };
  c.itens.forEach(x => { const s = pldPortaoEstado(x).estado; if (n[s] != null) n[s]++; });
  box.innerHTML = `<div class="bloco"><div class="bloco-cab"><h2>Liberação do fluxo — material · descarregamento · checklist</h2></div>
    <p class="nota">Antes de cada atividade, responda em ordem: <b>o material chegou?</b> → <b>foi descarregado?</b> → <b>checklist aprovado?</b> (esta última só para o que vem depois do checklist no galpão). <b>Sim</b> = prossegue; <b>Não</b> = <b>retorna</b> àquela etapa e a atividade fica bloqueada (informe a previsão de chegada para o plano calcular o atraso). A resposta fica gravada com data, hora e quem respondeu, e entra na versão “Planejamento completo — gestão”.</p>
    <p class="nota"><b>${n.liberada}</b> liberada(s) · <b>${n.pendente}</b> a confirmar · <b class="${n.retorna ? 'valor-neg' : ''}">${n.retorna}</b> retornando</p>
    <div class="tabela-rolagem"><table class="pl-tab pl-lib"><thead><tr><th>Atividade</th><th>Etapa do fluxo</th>${PLD_PORTOES.map(g => `<th>${g.rot}</th>`).join('')}<th>Situação</th></tr></thead><tbody>${linhas}</tbody></table></div></div>`;
}
// Obs.: item sem respostas volta do servidor com portoes = [] (array vazio do PHP); gravar propriedades num array as perderia
async function plLibGravar(chave, mut) {
  const pl = plPlano(PL.sel);
  if (!pl) return;
  const itens = pl.itens.map(i => (i.chave === chave ? { ...i, portoes: mut(Array.isArray(i.portoes) ? {} : JSON.parse(JSON.stringify(i.portoes || {}))) } : i));
  try {
    await postar(API + 'planos', { plano: { ...pl, itens } });
    await plCarregar(true);
    plRenderPainel();
  } catch (e) { toast(e.message || 'Não foi possível gravar a resposta.', true); }
}
document.addEventListener('click', ev => {
  const bt = ev.target.closest && ev.target.closest('[data-pl-lib]');
  if (!bt) return;
  const k = bt.dataset.g, r = bt.dataset.r, ordem = PLD_PORTOES.map(g => g.k);
  plLibGravar(bt.dataset.plLib, pt => {
    if (pt[k] && pt[k].r === r) delete pt[k];             // clicar de novo limpa a resposta
    else pt[k] = { ...(pt[k] || {}), r };
    if (r === 'sim' || !pt[k]) { /* sim ou limpar: respostas seguintes continuam valendo */ }
    if (!pt[k] || pt[k].r !== 'sim') ordem.slice(ordem.indexOf(k) + 1).forEach(q => delete pt[q]);   // não/limpar: o fluxo retorna, as perguntas seguintes recomeçam
    return pt;
  });
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (!t.dataset || t.dataset.plLibPrev === undefined) return;
  const k = t.dataset.g;
  plLibGravar(t.dataset.plLibPrev, pt => { if (pt[k]) pt[k].prev = t.value || null; return pt; });
});

// ---------------------------------------------------------------- efeito cascata de um impacto (usado na aba Impactos e no relatório)
// Impacto ou atraso numa atividade empurra as atividades POSTERIORES do fluxo da obra (ordem de PLD_FLUXOS): se a estrutura do
// fechamento atrasa, as telhas do fechamento e tudo o que vem depois sofrem. Nos anexos, só as atividades do mesmo anexo.
function pldEtapasPorNome(servico, frente) {
  const fluxo = pldFluxoDe(frente), serv = ganNorm(servico), reg = PLD_REGRAS[fluxo].find(([re]) => re.test(serv));
  return { fluxo, ids: reg ? reg[1] : [] };
}
function impactoCascata(servico, frente) {
  const m = pldEtapasPorNome(servico, frente);
  if (!m.ids.length) return null;
  const ordem = PLD_ORDEM[m.fluxo], suc = new Set(m.ids.flatMap(id => pldSuc(m.fluxo, id)));
  const posteriores = (typeof plAtividades === 'function' ? plAtividades() : [])
    .map(a => ({ a, e: pldEtapasPorNome(a.it.servico, a.frente) }))
    .filter(({ a, e }) => e.fluxo === m.fluxo && e.ids.length && a.status !== 'CONCLUÍDO' && (m.fluxo === 'galpao' || ganNorm(a.frente) === ganNorm(frente))
      && e.ids.some(id => suc.has(id)))   // só o que depende (direta ou indiretamente) da etapa do impacto
    .sort((x, y) => ordem.indexOf(x.e.ids[0]) - ordem.indexOf(y.e.ids[0]) || (x.a.ini || '').localeCompare(y.a.ini || ''))
    .map(({ a, e }) => ({ nome: a.nome, fase: a.fase, frente: a.frente, etapa: pldEtapa(m.fluxo, e.ids[0]).nome, ini: a.ini, prazo: a.prazo, empresas: a.empresas || [], status: a.status }));
  const vezes = {};
  posteriores.forEach(p => { vezes[p.nome] = (vezes[p.nome] || 0) + 1; });
  posteriores.forEach(p => { p.rotulo = vezes[p.nome] > 1 ? `${p.nome} · Fase ${p.fase}` : p.nome; });   // mesmo serviço nas Fases 1 e 2
  return { fluxo: m.fluxo, etapa: pldEtapa(m.fluxo, m.ids[0]).nome, posteriores };
}

async function plBaixarDoc(pl) {
  const html = await plDocHtml(pl);
  const nome = `planejamento-${String(pl.nome || 'plano').replace(/[^\w\-]+/g, '_')}-${plBase()}.html`;
  reAbrirPrevia(html, nome, `Planejamento · ${pl.nome || ''}`);   // visualização antes de baixar
}

let PLDC_GERANDO=false;
document.addEventListener('click',async ev=>{
  const b=ev.target.closest&&ev.target.closest('[data-pl-doc], [data-pl-email]');
  document.querySelectorAll('.pl-doc-menu[open]').forEach(m=>{if(b||!m.contains(ev.target))m.open=false;});
  if(!b||PLDC_GERANDO)return;
  const pl=plPlano(PL.sel);if(!pl)return;
  PLDC_GERANDO=true;b.disabled=true;
  const tipo=b.dataset.plDoc||b.dataset.plEmail;
  const gerar=()=>tipo==='cliente'?plBaixarDocCliente(pl):plBaixarDoc(pl);
  try{
    if(b.dataset.plEmail){   // mesmo documento, mas abre a janela de e-mail em vez da visualização
      if(typeof reEmailIniciar!=='function')throw new Error('Atualize a página (Ctrl+F5) e tente de novo.');
      reEmailIniciar('planejamento',()=>{});
    }
    await gerar();
  }
  catch(e){if(typeof reEmailCancelarPendente==='function')reEmailCancelarPendente();toast('Não foi possível gerar o documento: '+(e.message||e),true);}
  finally{PLDC_GERANDO=false;b.disabled=false;}
});
document.addEventListener('keydown',ev=>{
  if(ev.key!=='Escape')return;
  document.querySelectorAll('.pl-doc-menu[open]').forEach(m=>{m.open=false;m.querySelector('summary')?.focus();});
});


function pldcPosicionarMenu(menu){
  const box=menu.querySelector('.pl-doc-opcoes'),botao=menu.querySelector('summary');
  if(!box||!botao)return;
  const r=botao.getBoundingClientRect();
  box.style.position='fixed';
  box.style.left=Math.max(12,Math.min(r.left,window.innerWidth-box.offsetWidth-12))+'px';
  box.style.right='auto';
  box.style.top=Math.max(12,Math.min(r.bottom+5,window.innerHeight-box.offsetHeight-12))+'px';
}
document.addEventListener('toggle',ev=>{
  if(ev.target.matches?.('.pl-doc-menu')&&ev.target.open)pldcPosicionarMenu(ev.target);
},true);
window.addEventListener('resize',()=>document.querySelectorAll('.pl-doc-menu[open]').forEach(m=>m.open=false));







// PDF enxuto: Gantt das metas e efetivo na mesma escala de datas.
function plgvTexto(s, limite) {
  const palavras=String(s||'').split(/\s+/), linhas=[];let atual='';
  for(const palavra of palavras){if(atual&&(atual+' '+palavra).length>limite){linhas.push(atual);atual=palavra;}else atual+=(atual?' ':'')+palavra;}
  if(atual)linhas.push(atual);return linhas.length?linhas:['—'];
}
function plgvDados(pl) {
  const d=pldcDados(pl), itens=d.c.itens.map(x=>x.it);
  const datas=[d.pl.inicio,d.pl.fim,...itens.flatMap(i=>[i.inicio,i.fim])];
  if(datas.some(v=>!Number.isFinite(pldcDataMs(v))))throw new Error('Confira as datas das atividades do planejamento.');
  const ini=datas.slice().sort()[0],fim=datas.slice().sort().at(-1);
  const efetivo=plEfetivoDados({itens},ini,fim), equip=plEquipDados({itens},ini,fim), dias=[];
  for(let t=pldcDataMs(ini);t<=pldcDataMs(fim);t+=86400000)dias.push(new Date(t).toISOString().slice(0,10));
  const diario=new Map(efetivo.dias.map(x=>[x.data,x]));
  // Linha compacta (2 linhas de texto, 24 px): atividade + local/empresa; recursos ficam no histograma e nos cartões.
  const linhas=itens.map((it,i)=>({it,numero:i+1,titulo:plgvCorta(it.atividade,45),local:plgvCorta(cap(it.frente||it.onde||'')+(it.empresa?' · '+it.empresa:''),62),alt:PLGV_LIN}));
  // Um quadro só até 45 dias (colunas estreitas). Planos mais longos: quadros de até 31 dias, cada um com as atividades que têm prazo nele.
  const nJan=dias.length<=45?1:Math.ceil(dias.length/31),tam=Math.ceil(dias.length/nJan),janelas=[];for(let i=0;i<dias.length;i+=tam)janelas.push(dias.slice(i,i+tam));
  const picos=efetivo.dias.filter(x=>x.pessoas===efetivo.pico&&x.pessoas>0).map(x=>x.data);
  return {pl:d.pl,emp:d.emp,itens,calculados:d.c.itens,efetivo,equip,diario,linhas,janelas,picos,ini,fim};
}
// Todas as atividades no mesmo quadro; só quando não cabem numa folha A4 o quadro continua na folha seguinte (o histograma fica uma vez, no fim).
function plgvLotes(d,linhas,primeira){
  const hist=PLGV_HIST+d.equip.grupos.length*PLGV_EQ,lotes=[];let resto=linhas.slice(),max=primeira?PLGV_MAX1:PLGV_MAX;
  for(;;){const cabeUlt=Math.max(3,Math.floor((max-PLGV_CAB-hist)/PLGV_LIN));if(resto.length<=cabeUlt)break;
    const n=Math.max(3,Math.min(Math.floor((max-PLGV_CAB-18)/PLGV_LIN),resto.length-3));lotes.push(resto.slice(0,n));resto=resto.slice(n);max=PLGV_MAX;}
  lotes.push(resto);return lotes;
}
const PLGV_LIN=21,PLGV_CAB=36,PLGV_HIST=62,PLGV_EQ=20,PLGV_MAX=800,PLGV_MAX1=680;   // alturas em px do quadro (1280 de largura); MAX1 = o que cabe na 1ª folha A4 depois da capa e dos cartões
// Legenda do traço colorido à esquerda de cada atividade = prioridade definida no 5W2H.
function plgvLegPrioridade(){return '<span class="plgv-leg-pri"><b>Prioridade:</b>'+['baixa','normal','alta','urgente'].map(v=>{const p=plPrioridade({prioridade:v});return '<span><i class="pri" style="background:'+p.cor+'"></i> '+p.nome+'</span>';}).join('')+'</span>';}
function plgvCorta(s,n){s=String(s||'').replace(/\s+/g,' ').trim()||'—';return s.length>n?s.slice(0,n-1).trimEnd()+'…':s;}
// Pessoas-dia de uma atividade dentro dos dias informados (só dias úteis do plano).
function plgvPessoasDia(d,it,dias){const n=plEfetivoNumero(it.pessoas);if(n==null)return null;return dias.filter(x=>x>=it.inicio&&x<=it.fim&&d.diario.has(x)).length*n;}
function plgvSvg(d, dias, linhas, comHist) {
  const W=1280,L=430,T=78,C=(W-L-T)/dias.length,H=PLGV_CAB,altura=linhas.reduce((s,l)=>s+l.alt,0),base=H+altura,eqs=comHist?d.equip.grupos:[],B=base+(comHist?PLGV_HIST+eqs.length*PLGV_EQ:0)+(comHist?0:18);
  const fmt=data=>fdA(data).slice(0,5), pessoas=it=>plEfetivoNumero(it.pessoas), xt=W-T, mx=xt+T/2;
  let s='<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Cronograma planejado e efetivo diário" viewBox="0 0 '+W+' '+B+'" width="1280" height="'+B+'" class="plgv-svg" font-family="Arial, sans-serif">';
  s+='<rect width="'+W+'" height="'+B+'" rx="5" fill="#fff"/><rect width="'+W+'" height="'+H+'" fill="#0a2c57"/>';
  const txt=(x,y,t,size=10,fill='#14202b',peso=400,anc='start')=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+fill+'" font-weight="'+peso+'" text-anchor="'+anc+'">'+esc(t)+'</text>';
  s+=txt(8,23,'Nº · ATIVIDADE / LOCAL',10,'#fff',700)+txt(292,23,'META',10,'#fff',700,'middle')+txt(343,17,'PESSOAS',9,'#fff',700,'middle')+txt(343,30,'POR DIA',8,'#dce7f5',400,'middle')+txt(395,17,'INÍCIO',9,'#fff',700,'middle')+txt(395,30,'FIM',8,'#dce7f5',400,'middle');
  s+='<rect x="'+xt+'" y="0" width="'+T+'" height="'+B+'" fill="#f3f6fa"/><rect x="'+xt+'" y="0" width="'+T+'" height="'+H+'" fill="#123d70"/>'+txt(mx,17,'SOMA',9,'#fff',700,'middle')+txt(mx,30,'no quadro',8,'#dce7f5',400,'middle');
  dias.forEach((data,i)=>{const x=L+i*C,util=diaUtil(data),mes=data.slice(8)+'/'+data.slice(5,7);s+='<rect x="'+x+'" y="'+H+'" width="'+C+'" height="'+(B-H)+'" fill="'+(util?'#fff':'#eef1f5')+'"/>';
    s+='<line x1="'+x+'" x2="'+x+'" y1="0" y2="'+B+'" stroke="#dbe2eb" stroke-width=".6"/>';
    const semana=['D','S','T','Q','Q','S','S'][new Date(data+'T12:00:00Z').getUTCDay()];s+=txt(x+C/2,15,semana,8,'#c6d7eb',400,'middle')+txt(x+C/2,29,mes.slice(0,2),9,'#fff',700,'middle');});
  let y=H;
  linhas.forEach((l,n)=>{const it=l.it,a=y,h=l.alt,quant=Number(it.qtd),num=pessoas(it),pd=plgvPessoasDia(d,it,dias);
    s+='<rect x="0" y="'+a+'" width="'+L+'" height="'+h+'" fill="'+(n%2?'#f6f8fb':'#fff')+'"/><rect x="0" y="'+(a+3)+'" width="3" height="'+(h-6)+'" fill="'+plPrioridade(it).cor+'"/>';
    s+=txt(8,a+9.5,String(l.numero).padStart(2,'0')+'  '+l.titulo,9,'#142c46',700)+txt(25,a+18,l.local,7,'#65758a');
    s+=txt(292,a+9.5,Number.isFinite(quant)?plFmt(quant,it.unidade):'—',9.5,'#142c46',700,'middle')+txt(292,a+18,it.unidade||'un',7,'#65758a',400,'middle');
    s+=txt(343,a+14,num==null?'A definir':nf(num,0),num==null?8:10.5,num==null?'#a46a09':'#0b4f9c',700,'middle');
    s+=txt(395,a+9.5,fmt(it.inicio),8,'#142c46',600,'middle')+txt(395,a+18,fmt(it.fim),8,'#65758a',400,'middle');
    dias.forEach((data,i)=>{if(data<it.inicio||data>it.fim)return;const x=L+i*C;
      s+='<rect x="'+(x+1)+'" y="'+(a+5)+'" width="'+Math.max(1,C-2)+'" height="'+(h-10)+'" rx="2" fill="'+(diaUtil(data)?'#1765b3':'#dce7f2')+'"/>';});
    s+=txt(mx,a+14,pd==null?'—':nf(pd,0)+' p·d',9,pd?'#0b4f9c':'#8193a6',pd?700:400,'middle');
    s+='<line x1="0" x2="'+W+'" y1="'+(a+h)+'" y2="'+(a+h)+'" stroke="#e3e8ef"/>';y+=h;});
  if(!comHist){s+='<rect x="0" y="'+base+'" width="'+W+'" height="18" fill="#f6f8fb"/>'+txt(8,base+12.5,'Continua no próximo quadro · o histograma soma todas as atividades e fica no fim do quadro.',9,'#65758a',600);return s+'</svg>';}
  const somaJan=dias.reduce((t,x)=>t+(d.diario.get(x)?.pessoas||0),0),pendJan=dias.some(x=>(d.diario.get(x)?.pendentes||0)>0);
  s+='<rect x="0" y="'+base+'" width="'+L+'" height="'+PLGV_HIST+'" fill="#eff4fa"/>'+txt(8,base+17,'EFETIVO DIÁRIO DO PLANO (pessoas)',10,'#0a2c57',700)+txt(8,base+31,'Soma das '+nf(d.itens.length,0)+' atividades simultâneas · vermelho = pico',8.5,'#65758a');
  if(d.efetivo.semEquipe)s+=txt(8,base+45,'Número laranja = há atividades com equipe a definir no dia',8.5,'#a46a09',600);
  dias.forEach((data,i)=>{const x=L+i*C,v=d.diario.get(data),q=v?.pessoas||0,pend=v?.pendentes||0,pico=q>0&&q===d.efetivo.pico,alt=q>0?Math.max(2,28*q/Math.max(1,d.efetivo.pico)):0;
    if(alt)s+='<rect x="'+(x+3)+'" y="'+(base+49-alt)+'" width="'+Math.max(1,C-6)+'" height="'+alt+'" rx="2" fill="'+(pico?'#c53030':'#4389c7')+'"/>';
    s+=txt(x+C/2,base+14,diaUtil(data)?nf(q,0)+(pend&&C>=28?'+?':''):'—',9,pend?'#a46a09':pico?'#c53030':'#0a2c57',700,'middle')+txt(x+C/2,base+58,fmt(data),7,'#65758a',400,'middle');});
  s+=txt(mx,base+30,nf(somaJan,0)+(pendJan?'+?':''),13,'#0a2c57',700,'middle')+txt(mx,base+43,'pessoas-dia',8,'#65758a',400,'middle');
  eqs.forEach((g,n)=>{const y=base+PLGV_HIST+n*PLGV_EQ,soma=dias.reduce((t,x)=>t+(g.diario.get(x)||0),0);s+='<rect x="0" y="'+y+'" width="'+L+'" height="'+PLGV_EQ+'" fill="#eff6f6"/>'+txt(8,y+13.5,plgvCorta(g.equipamento,46),9.5,'#135b65',700)+txt(L-8,y+13.5,'Pico: '+nf(g.pico,0),8.5,'#135b65',600,'end');dias.forEach((data,i)=>{const q=g.diario.get(data)||0,x=L+i*C,cor=q>0&&q===g.pico?'#b45309':'#267e87';if(q>0)s+='<rect x="'+(x+2)+'" y="'+(y+3)+'" width="'+Math.max(1,C-4)+'" height="'+(PLGV_EQ-6)+'" rx="2" fill="'+cor+'"/>';s+=txt(x+C/2,y+13.5,diaUtil(data)?nf(q,0):'—',9,q>0?'#fff':'#8193a6',q>0?700:400,'middle');});s+=txt(mx,y+13.5,nf(soma,0)+' un·d',9.5,'#135b65',700,'middle')+'<line x1="0" x2="'+W+'" y1="'+y+'" y2="'+y+'" stroke="#dbe2eb"/>';});
  s+='<line x1="0" x2="'+W+'" y1="'+base+'" y2="'+base+'" stroke="#0a2c57" stroke-width="1.5"/><line x1="'+xt+'" x2="'+xt+'" y1="0" y2="'+B+'" stroke="#9fb3c8"/></svg>';return s;
}
// Somatório do histograma no período inteiro do plano: atividades, efetivo e equipamentos.
function plgvSomatorio(d){
  const uteis=d.efetivo.dias.length,linhaAt=d.linhas.map(l=>{const it=l.it,pd=plgvPessoasDia(d,it,d.efetivo.dias.map(x=>x.data)),du=d.efetivo.dias.filter(x=>x.data>=it.inicio&&x.data<=it.fim).length;return '<tr><td>'+String(l.numero).padStart(2,'0')+'</td><td><b>'+esc(it.atividade)+'</b><small>'+esc(cap(it.frente||it.onde||'')+(it.empresa?' · '+it.empresa:''))+'</small></td><td>'+fdA(it.inicio).slice(0,5)+' a '+fdA(it.fim).slice(0,5)+'</td><td class="n">'+nf(du,0)+'</td><td class="n">'+(plEfetivoNumero(it.pessoas)==null?'A definir':nf(Number(it.pessoas),0))+'</td><td class="n"><b>'+(pd==null?'—':nf(pd,0))+'</b></td></tr>';}).join('');
  const diasEf=d.efetivo.dias.filter(x=>x.pessoas>0).length,eqs=d.equip.grupos.map(g=>{const dc=[...g.diario.values()].filter(v=>v>0).length;return '<tr><td>'+esc(g.equipamento)+'</td><td class="n">'+nf(g.pico,0)+'</td><td class="n">'+nf(dc,0)+'</td><td class="n">'+(dc?nf(g.unidadesDias/dc,1):'—')+'</td><td class="n"><b>'+nf(g.unidadesDias,0)+' un·dia</b></td></tr>';}).join('');
  const pend=d.efetivo.semEquipe?' <span class="plgv-pend">+ '+nf(d.efetivo.semEquipe,0)+' atividade(s) a definir</span>':'';
  return '<section class="plgv-soma"><div class="plgv-faixa"><b>SOMATÓRIO DO HISTOGRAMA · '+fdA(d.ini)+' a '+fdA(d.fim)+'</b><span>'+nf(uteis,0)+' dia(s) útil(eis) no período</span></div>'+
    '<table class="plgv-tab"><thead><tr><th>Nº</th><th>Atividade / local</th><th>Período</th><th class="n">Dias úteis</th><th class="n">Pessoas/dia</th><th class="n">Pessoas-dia</th></tr></thead><tbody>'+linhaAt+'</tbody><tfoot><tr><td colspan="5">TOTAL DO HISTOGRAMA DE PESSOAS'+pend+'</td><td class="n">'+nf(d.efetivo.pessoasDias,0)+'</td></tr></tfoot></table>'+
    '<table class="plgv-tab plgv-tab-res"><thead><tr><th>Recurso</th><th class="n">Pico diário</th><th class="n">Dias com alocação</th><th class="n">Média nos dias alocados</th><th class="n">Somatório</th></tr></thead><tbody><tr><td><b>Efetivo (pessoas)</b></td><td class="n">'+nf(d.efetivo.pico,0)+'</td><td class="n">'+nf(diasEf,0)+'</td><td class="n">'+(diasEf?nf(d.efetivo.pessoasDias/diasEf,1):'—')+'</td><td class="n"><b>'+nf(d.efetivo.pessoasDias,0)+' pessoas-dia</b></td></tr>'+eqs+'</tbody></table>'+
    '<p class="plgv-nota">Pessoas-dia = pessoas por dia × dias úteis da atividade. O total é a soma de todas as linhas do histograma (iguais à soma das barras diárias). Equipamentos em unidade-dia (un·dia).</p></section>';
}
async function plGanttVisualHtml(pl,cliente=false) {
  const d=plgvDados(pl);if(typeof tplIdentidadeCarregar==='function')await tplIdentidadeCarregar();await tplLogosCarregar();
  const pend=d.efetivo.semEquipe,picoTxt=pend?'Pico mínimo confirmado':'Pico de pessoas',picoDatas=d.picos.slice(0,3).map(x=>fdA(x)).join(' · ')+(d.picos.length>3?' · +'+(d.picos.length-3)+' dia(s)':'');
  const cards='<div class="plgv-indicadores"><div><small>ATIVIDADES PLANEJADAS</small><b>'+nf(d.itens.length,0)+'</b></div><div class="plgv-pico"><small>'+picoTxt.toUpperCase()+'</small><b>'+nf(d.efetivo.pico,0)+' <em>pessoas'+(pend?' + a definir':'')+'</em></b><span>'+esc(picoDatas||'Sem equipe quantificada')+'</span></div><div><small>ALOCAÇÃO NO PERÍODO</small><b>'+nf(d.efetivo.pessoasDias,0)+' <em>pessoas-dia</em></b><span>'+nf(pend,0)+' atividade(s) sem equipe definida</span></div></div>';
  const quadros=d.janelas.map(dias=>{const linhas=d.janelas.length>1?d.linhas.filter(l=>l.it.inicio<=dias.at(-1)&&l.it.fim>=dias[0]):d.linhas;return {dias,linhas,fora:d.linhas.length-linhas.length,lotes:plgvLotes(d,linhas,dias===d.janelas[0])};});
  const total=quadros.reduce((t,q)=>t+q.lotes.length,0);let pagina=0;
  const folhas=quadros.map(q=>q.lotes.map((linhas,k)=>{pagina++;const ult=k===q.lotes.length-1,dias=q.dias;return '<section class="plgv-folha"><div class="plgv-faixa"><div class="plgv-faixa-tit"><b>CRONOGRAMA DE EXECUÇÃO'+(d.emp?' · '+esc(d.emp):'')+' · '+nf(q.linhas.length,0)+' atividade(s)'+(q.fora?' com prazo neste período ('+nf(q.fora,0)+' fora dele)':'')+'</b>'+plgvLegPrioridade()+'</div><span>'+fdA(dias[0])+' a '+fdA(dias.at(-1))+(q.lotes.length>1?' · atividades '+linhas[0].numero+' a '+linhas.at(-1).numero:'')+' · quadro '+pagina+'/'+total+'</span></div>'+plgvSvg(d,dias,linhas,ult)+(ult?'<div class="plgv-legenda"><span><i></i> Prazo planejado</span><span><i class="cinza"></i> Fim de semana</span><span><i class="vermelho"></i> Pico de pessoas</span><span>SOMA = pessoas-dia (p·d) e unidades-dia (un·d) dos dias deste quadro</span></div>':'')+'</section>';}).join('')).join('');
  const corpo=cards+folhas+plgvSomatorio(d)+'<p class="plgv-nota">Planejado: conferir disponibilidade. Equipamentos sem definição: '+d.equip.semInfo+'. Alocações compartilhadas devem ser ajustadas. Datas sujeitas a alterações.</p>'+plgvDetalhes(d,cliente);
  return tplDocumento({titulo:'Cronograma e histograma de recursos',subtitulo:(d.pl.nome||'Planejamento')+' · Início planejado: '+fdA(d.pl.inicio)+' · Fim planejado: '+fdA(d.pl.fim),meta:'Metas do período · pessoas e equipamentos por data'+(d.emp?' · '+d.emp:''),corpo,css:PLGV_CSS,publico:cliente?'cliente':'gestao'});
}

function plEquipResumo(it){if(!Array.isArray(it.equipamentos))return 'Equipamentos: a definir';if(!it.equipamentos.length)return 'Sem equipamentos';return it.equipamentos.map(e=>e.equipamento+' x'+nf(Number(e.quantidade)||0,0)).join(' · ');}
function plgvFluxoLimpo(d){
  const numeros=new Map(d.itens.map((it,i)=>[it.chave,i+1]));
  const blocos=['galpao','anexo'].map(fluxo=>{const xs=d.calculados.filter(x=>pldEtapasDe(x).fluxo===fluxo&&!pldcFechamento(x)),ids=[...new Set(xs.flatMap(x=>pldEtapasDe(x).ids))];if(!ids.length)return '';const lay=pldLayout(fluxo,ids),etapa=id=>{const e=pldEtapa(fluxo,id);const refs=xs.filter(x=>pldEtapasDe(x).ids.includes(id)).map(x=>numeros.get(x.it.chave));return '<div class="plgv-fluxo-no"><b>'+esc(e?.nome||id)+'</b><small>Atividade(s): '+refs.map(n=>'#'+String(n).padStart(2,'0')).join(', ')+'</small></div>';};const cadeia=ids=>ids.map((id,i)=>(i?'<span class="plgv-seta">→</span>':'')+etapa(id)).join('');return '<div class="plgv-fluxo"><h3>'+esc(PLD_FLUXOS[fluxo].nome)+'</h3><div class="plgv-fluxo-linha">'+cadeia(lay.main)+'</div>'+(lay.grupos||[]).map(g=>'<div class="plgv-ramo"><small>Ramo paralelo · após '+esc(g.entradas.map(id=>pldEtapa(fluxo,id)?.nome||id).join(' + ')||'início')+(g.saidas.length?' · libera '+esc(g.saidas.map(id=>pldEtapa(fluxo,id)?.nome||id).join(' + ')):'')+'</small><div class="plgv-fluxo-linha">'+cadeia(g.ids)+'</div></div>').join('')+'</div>';}).join('');
  const sem=d.calculados.filter(x=>!pldEtapasDe(x).ids.length&&!pldcFechamento(x));return blocos+plgvFluxoFechamento(d,numeros)+(sem.length?'<p class="plgv-nota">Sem vínculo a uma etapa do fluxo: '+sem.map(x=>esc(x.it.atividade)).join('; ')+'. Não foi presumida uma sequência para esses itens.</p>':'');
}
function plgvFluxoFechamento(d,numeros){const locais=new Map();for(const x of d.calculados){const tipo=pldcFechamento(x);if(!tipo)continue;const k=ganNorm(x.it.frente);if(!locais.has(k))locais.set(k,{nome:x.it.frente,tipos:new Map()});const g=locais.get(k);if(!g.tipos.has(tipo))g.tipos.set(tipo,[]);g.tipos.get(tipo).push(numeros.get(x.it.chave));}const nomes={pre:'Pré-montagem de terças',sup:'Instalação de suportes',inst:'Instalação de terças',alin:'Alinhamento de terças',telha:'Instalação de telhas',estrutura:'Estrutura do fechamento'};return [...locais.values()].map(g=>{const node=id=>'<div class="plgv-fluxo-no"><b>'+nomes[id]+'</b><small>Atividade(s): '+g.tipos.get(id).map(n=>'#'+String(n).padStart(2,'0')).join(', ')+'</small></div>';const partes=[];const primeira=['pre','sup','estrutura'].filter(id=>g.tipos.has(id));if(primeira.length)partes.push(primeira.map(node).join('<span class="plgv-seta">+</span>'));for(const id of ['inst','alin','telha'])if(g.tipos.has(id))partes.push(node(id));return '<div class="plgv-fluxo"><h3>'+esc(cap(g.nome))+'</h3><div class="plgv-fluxo-linha">'+partes.join('<span class="plgv-seta">→</span>')+'</div></div>';}).join('');}
function plgvDetalhes(d,cliente){const mapa=new Map(d.calculados.map(x=>[x.it.chave,x]));const cards=d.itens.map((it,i)=>{const x=mapa.get(it.chave),n=String(i+1).padStart(2,'0');const porque=cliente&&x?pldcPremissa(x):(it.por_que||'Justificativa a definir no planejamento.');const oque=cliente&&x?pldcAcao(x):(it.o_que||it.atividade);const equipamentos=Array.isArray(it.equipamentos)&&it.equipamentos.length?it.equipamentos.map(e=>esc(e.equipamento)+' x'+nf(Number(e.quantidade),0)+' · '+fdA(e.periodo_manual?e.inicio:it.inicio)+' a '+fdA(e.periodo_manual?e.fim:it.fim)).join('<br>'):esc(plEquipResumo(it));return '<article class="plgv-acao"><header><span>'+n+'</span><div><b>'+esc(it.atividade)+'</b> '+plPrioridadeBadge(it)+'<small>'+esc(cap(it.frente||it.onde||''))+'</small></div></header><p class="plgv-acao-meta">'+fdA(it.inicio)+' a '+fdA(it.fim)+' · '+plFmt(Number(it.qtd),it.unidade)+' '+esc(it.unidade||'un')+' · '+(plEfetivoNumero(it.pessoas)==null?'Equipe a definir':nf(Number(it.pessoas),0)+' pessoas/dia')+'</p><p><strong>Por que / objetivo</strong>'+esc(porque)+'</p><p><strong>Equipamentos previstos</strong>'+equipamentos+'</p>'+'</article>';}).join('');return '<section class="plgv-detalhes"><div class="plgv-detalhes-titulo"><b>FLUXO E PLANO DE AÇÃO POR ATIVIDADE</b><span>'+esc(d.pl.nome||'Planejamento')+'</span></div><h2>1. Fluxo das atividades planejadas</h2>'+plgvFluxoLimpo(d)+'<p class="plgv-nota">Encadeamento baseado nas dependências do fluxo da obra. A numeração identifica os tópicos das atividades abaixo; não representa percentuais de avanço.</p><h2>2. Objetivo e recursos de cada atividade</h2><div class="plgv-acoes">'+cards+'</div></section>';}

const PLGV_CSS='<style>@page{size:A4 landscape}.tpl-pagina{max-width:1400px}.tpl-capa{filter:none;margin-bottom:12px}.tpl-capa-fundo{padding:10px 22px;clip-path:none;background:var(--tae);border-bottom:4px solid var(--tv);display:grid;grid-template-columns:220px 1fr;column-gap:24px}.tpl-capa-fundo:before,.tpl-capa-fundo:after,.tpl-ficha{display:none}.tpl-marcas{grid-column:1;grid-row:1 / span 2;gap:8px;align-items:center}.tpl-chip{padding:5px 8px;border-radius:5px;box-shadow:none}.tpl-chip img,.tpl-chip svg{max-width:95px!important;max-height:34px!important}.tpl-marca small{font-size:8px}.tpl-obra-leg{display:none}.tpl-titulos{grid-column:2;grid-row:1;max-width:none;margin:0}.tpl-titulos h1{font-size:23px;margin:0 0 6px;text-shadow:none}.tpl-titulos p{font-size:12px}.tpl-meta{grid-column:2;grid-row:2;margin:8px 0 0;font-size:10px}.tpl-corpo{padding:0 9mm 4mm}.plgv-indicadores{display:grid;grid-template-columns:1fr 1.7fr 1.3fr;gap:10px;margin:10px 0 16px}.plgv-indicadores>div{background:#f1f5f9;border-left:4px solid #4389c7;padding:7px 12px}.plgv-indicadores small{display:block;font-size:9px;letter-spacing:.06em;color:#5b6d82}.plgv-indicadores b{display:block;font-size:23px;color:#0a2c57;margin-top:4px}.plgv-indicadores em{font-style:normal;font-size:12px;font-weight:500}.plgv-indicadores span{display:block;font-size:10px;color:#65758a;margin-top:3px}.plgv-indicadores .plgv-pico{border-color:#c53030}.plgv-pico b{color:#a52026}.plgv-faixa{display:flex;justify-content:space-between;gap:12px;margin:8px 0;font-size:10px;color:#0a2c57}.plgv-folha{break-inside:avoid;margin-bottom:14px}.plgv-svg{display:block;width:100%;height:auto;border:1px solid #dbe2eb;border-radius:5px}.plgv-legenda{display:flex;gap:18px;flex-wrap:wrap;font-size:9px;color:#65758a;padding:8px 0}.plgv-legenda span{display:inline-flex;align-items:center;gap:5px}.plgv-legenda i{display:inline-block;width:10px;height:7px;background:#1765b3}.plgv-legenda .cinza{background:#e1e5eb}.plgv-legenda .vermelho{background:#c53030}.plgv-faixa{align-items:center}.plgv-faixa-tit{display:flex;align-items:center;gap:14px;flex-wrap:wrap}.plgv-leg-pri{display:inline-flex;gap:9px;align-items:center;padding:2px 9px;border:1px solid #dbe2eb;border-radius:4px;background:#f8fafc;font-size:9px;color:#33475b}.plgv-leg-pri>b{color:#0a2c57;font-weight:700}.plgv-leg-pri span{display:inline-flex;align-items:center;gap:4px}.plgv-leg-pri i.pri{display:inline-block;width:4px;height:11px;border-radius:1px}.plgv-nota{font-size:9px;line-height:1.5;color:#65758a;margin:3px 0 8px}.plgv-soma{break-inside:avoid;margin:6px 0 12px}.plgv-tab{width:100%;border-collapse:collapse;font-size:9px;margin:4px 0 8px}.plgv-tab th{background:#0a2c57;color:#fff;font-size:8.5px;padding:3px 6px;text-align:left;font-weight:700}.plgv-tab td{padding:2px 6px;border-bottom:1px solid #e3e8ef;line-height:1.25;vertical-align:middle}.plgv-tab td small{display:block;font-size:8px;color:#65758a}.plgv-tab tbody tr:nth-child(even) td{background:#f6f8fb}.plgv-tab .n{text-align:right;white-space:nowrap}.plgv-tab tfoot td{background:#eff4fa;font-weight:700;color:#0a2c57;border-top:2px solid #0a2c57;font-size:10px;padding:4px 6px}.plgv-tab-res td{font-size:9.5px}.plgv-pend{color:#a46a09;font-weight:600;font-size:8.5px}@media print{.tpl-esp-topo{height:6mm!important}.tpl-esp-base{height:12mm!important}.tpl-capa{margin-top:-6mm}.plgv-folha{break-inside:avoid}.tpl-corpo{padding-left:9mm;padding-right:9mm}}@media(max-width:700px){.tpl-capa-fundo{grid-template-columns:160px 1fr;gap:12px}.tpl-titulos h1{font-size:18px}}.plgv-detalhes{break-before:page;padding-top:12px}.plgv-detalhes-titulo{display:flex;justify-content:space-between;gap:12px;padding:10px 12px;background:#0a2c57;color:#fff;font-size:11px}.plgv-detalhes h2{background:none;clip-path:none;color:#0a2c57;padding:0;margin:10px 0 6px;text-transform:none;letter-spacing:0}.plgv-fluxo h3{border:0;padding:0;margin:4px 0;font-size:11px}.plgv-fluxo-linha{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0}.plgv-fluxo-no{flex:1;min-width:130px;max-width:220px;padding:6px 9px;border:1px solid #bfd1e5;border-left:4px solid #1765b3;background:#f0f5fa;border-radius:5px;break-inside:avoid}.plgv-fluxo-no b{display:block;font-size:11px;color:#0a2c57}.plgv-fluxo-no small{display:block;font-size:9px;color:#65758a;margin-top:5px}.plgv-seta{color:#1765b3;font-size:20px;font-weight:700}.plgv-ramo{border-top:1px dashed #c8d4e3;padding:5px 0}.plgv-ramo>small{font-size:9px;color:#65758a}.plgv-acoes{display:grid;grid-template-columns:1fr 1fr;gap:12px}.plgv-acao{padding:8px;border:1px solid #dbe2eb;border-radius:6px;break-inside:avoid}.plgv-acao header{display:flex;gap:9px;align-items:flex-start}.plgv-acao header>span{background:#0a2c57;color:#fff;padding:5px 7px;border-radius:4px;font-weight:700}.plgv-acao header b{font-size:12px;color:#0a2c57}.plgv-acao small{display:block;font-size:9px;color:#65758a;margin-top:3px}.plgv-acao p{font-size:10px;line-height:1.4;margin:4px 0 0}.plgv-acao strong{display:block;color:#0a2c57;font-size:9px;text-transform:uppercase;margin-bottom:3px}.plgv-acao-meta{background:#eff4fa;padding:4px;color:#506379}@media print{.plgv-detalhes{break-before:page}}@media(max-width:700px){.plgv-acoes{grid-template-columns:1fr}}</style>';
