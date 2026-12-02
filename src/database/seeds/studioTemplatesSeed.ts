import type { TemplateCategory } from '../../shared/schemas/productivity';

export interface StudioNativeTemplateSeed {
  id: string;
  name: string;
  category: TemplateCategory;
  legalAreaCode: string;
  description: string;
  purpose: string;
  bodyTemplate: string;
}

export interface SystemDocumentKitSeed {
  id: string;
  name: string;
  description: string;
  category: string;
  templateIds: string[];
}

const NOTE_REVISAO =
  'Nota de revisão profissional: verifique todos os campos, fatos específicos e adequação jurídica antes da emissão definitiva.';

export const STUDIO_NATIVE_TEMPLATES: readonly StudioNativeTemplateSeed[] = [
  // 1. Procurações (3)
  {
    id: 'tpl-studio-proc-01',
    name: 'Procuração Ad Judicia Ampla (Cível / Geral)',
    category: 'procuracao',
    legalAreaCode: 'civel',
    description: 'Mandato judicial com poderes amplos para representação em processo civil.',
    purpose: 'Outorga de poderes judiciais gerais do outorgante ao advogado constituído.',
    bodyTemplate: `PROCURAÇÃO AD JUDICIA

OUTORGANTE: {{cliente.nome}}, {{cliente.nacionalidade}}, {{cliente.estado_civil}}, {{cliente.profissao}}, portador(a) do RG nº {{cliente.rg}} e inscrito(a) no CPF/CNPJ sob o nº {{cliente.cpf}}, residente e domiciliado(a) em {{cliente.endereco}}.

OUTORGADO(A): {{advogado.nome}}, advogado(a) inscrito(a) na {{advogado.oab}}, com escritório profissional em {{escritorio.nome}}, situado em {{escritorio.endereco}}, telefone {{escritorio.telefone}}.

PODERES: Pelo presente instrumento particular de mandato, o(a) Outorgante confere ao(à) Outorgado(a) os poderes da cláusula "ad judicia", para o foro em geral, podendo propor ações, apresentar defesas, interpor recursos, acompanhar audiências, requerer certidões e substabelecer, com ou sem reserva de poderes, especialmente para atuação no interesse do(a) Outorgante.

(${NOTE_REVISAO})

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{cliente.nome}}
CPF/CNPJ: {{cliente.cpf}}`,
  },
  {
    id: 'tpl-studio-proc-02',
    name: 'Procuração Ad Judicia et Extra com Poderes Específicos',
    category: 'procuracao',
    legalAreaCode: 'civel',
    description: 'Inclui poderes especiais para transigir, desistir, firmar acordos e dar quitação.',
    purpose: 'Mandato com poderes específicos previstos na legislação processual civil mediante conferência expressa.',
    bodyTemplate: `PROCURAÇÃO AD JUDICIA ET EXTRA COM PODERES ESPECÍFICOS

OUTORGANTE: {{cliente.nome}}, {{cliente.nacionalidade}}, {{cliente.estado_civil}}, {{cliente.profissao}}, RG nº {{cliente.rg}}, CPF/CNPJ nº {{cliente.cpf}}, endereço em {{cliente.endereco}}.

OUTORGADO(A): {{advogado.nome}}, {{advogado.oab}}, integrante de {{escritorio.nome}}, {{escritorio.endereco}}, {{escritorio.telefone}}.

PODERES GERAIS E ESPECÍFICOS: Confere poderes da cláusula "ad judicia et extra", abrangendo o poder geral para o foro e, expressamente, os poderes especiais para confessar, reconhecer a procedência do pedido, transigir, desistir, renunciar ao direito sobre o qual se funda a ação, receber, dar quitação e firmar compromisso, bem como atuar perante órgãos públicos e privados.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{cliente.nome}}`,
  },
  {
    id: 'tpl-studio-proc-03',
    name: 'Procuração Administrativa Específica (Órgãos Públicos)',
    category: 'procuracao',
    legalAreaCode: 'administrativo',
    description: 'Representação extrajudicial perante autarquias, secretarias, cartórios e conselhos.',
    purpose: 'Protocolar requerimentos, obter vistas de processos administrativos e retirar certidões.',
    bodyTemplate: `PROCURAÇÃO ADMINISTRATIVA

OUTORGANTE: {{cliente.nome}}, RG nº {{cliente.rg}}, CPF/CNPJ nº {{cliente.cpf}}, residente e domiciliado(a) em {{cliente.endereco}}.

OUTORGADO(A): {{advogado.nome}}, {{advogado.oab}}, {{escritorio.nome}}, {{escritorio.endereco}}, {{escritorio.telefone}}.

OBJETO E PODERES: Representar o(a) Outorgante em sede exclusivamente administrativa perante órgãos públicos federais, estaduais e municipais, cartórios e entidades conveniadas, para protocolar pedidos, apresentar documentos, acompanhar vistorias, obter cópias integrais de processos administrativos e interpor recursos administrativos.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{cliente.nome}}`,
  },

  // 2. Substabelecimentos (3)
  {
    id: 'tpl-studio-subst-01',
    name: 'Substabelecimento com Reserva de Poderes',
    category: 'substabelecimento',
    legalAreaCode: '',
    description: 'Transfere poderes mantendo o advogado substabelecente na condução conjunta do feito.',
    purpose: 'Permitir atuação de advogado parceiro ou correspondente mantendo poderes do substabelecente.',
    bodyTemplate: `SUBSTABELECIMENTO COM RESERVA DE PODERES

Pelo presente instrumento, {{advogado.nome}}, inscrito(a) na {{advogado.oab}}, com escritório em {{escritorio.nome}} ({{escritorio.endereco}}), SUBSTABELECE, COM RESERVA DE IGUAIS PODERES, ao(à) advogado(a) {{substabelecido.nome}}, {{substabelecido.oab}}, os poderes que lhe foram outorgados por {{cliente.nome}} (CPF/CNPJ {{cliente.cpf}}), para atuação no processo nº {{processo.numero}}, em trâmite perante a {{processo.vara}} da Comarca de {{processo.comarca}} ({{processo.tribunal}}).

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}}
{{advogado.oab}}`,
  },
  {
    id: 'tpl-studio-subst-02',
    name: 'Substabelecimento sem Reserva de Poderes',
    category: 'substabelecimento',
    legalAreaCode: '',
    description: 'Transfere integralmente o mandato ao novo patrono, desligando o substabelecente.',
    purpose: 'Formalizar transferência definitiva de patrocínio com ciência prévia recomendada ao cliente.',
    bodyTemplate: `SUBSTABELECIMENTO SEM RESERVA DE PODERES

Pelo presente instrumento, {{advogado.nome}}, {{advogado.oab}}, integrante de {{escritorio.nome}} ({{escritorio.endereco}}), SUBSTABELECE, SEM RESERVA DE PODERES, ao(à) advogado(a) {{substabelecido.nome}}, {{substabelecido.oab}}, os poderes conferidos por {{cliente.nome}} (CPF/CNPJ {{cliente.cpf}}), relativos ao processo nº {{processo.numero}} ({{processo.vara}} - {{processo.comarca}} / {{processo.tribunal}}).

Registro: recomenda-se ciência formal do(a) cliente nos autos e acerto prévio de honorários proporcionais, quando aplicável.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}}
{{advogado.oab}}`,
  },
  {
    id: 'tpl-studio-subst-03',
    name: 'Substabelecimento Específico para Audiência ou Diligência',
    category: 'substabelecimento',
    legalAreaCode: '',
    description: 'Substabelecimento limitado à realização de audiência, despacho ou diligência pontual.',
    purpose: 'Delegação restrita a ato processual determinado sem ampliação indevida de mandato.',
    bodyTemplate: `SUBSTABELECIMENTO ESPECÍFICO PARA ATO DETERMINADO

{{advogado.nome}}, {{advogado.oab}}, {{escritorio.nome}}, SUBSTABELECE, COM RESERVA DE PODERES, ao(à) advogado(a) {{substabelecido.nome}}, {{substabelecido.oab}}, exclusivamente os poderes necessários para representar {{cliente.nome}} na diligência/audiência designada no processo nº {{processo.numero}}, perante a {{processo.vara}} de {{processo.comarca}}.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}}
{{advogado.oab}}`,
  },

  // 3. Declarações (3)
  {
    id: 'tpl-studio-decl-01',
    name: 'Declaração de Hipossuficiência Econômica',
    category: 'declaracao',
    legalAreaCode: '',
    description: 'Declaração para instrução de pedido de gratuidade da justiça.',
    purpose: 'Formalizar declaração pessoal do cliente quanto à insuficiência de recursos.',
    bodyTemplate: `DECLARAÇÃO DE HIPOSSUFICIÊNCIA ECONÔMICA

Eu, {{cliente.nome}}, {{cliente.nacionalidade}}, {{cliente.estado_civil}}, {{cliente.profissao}}, portador(a) do RG nº {{cliente.rg}} e CPF nº {{cliente.cpf}}, residente em {{cliente.endereco}}, DECLARO, sob responsabilidade legal, não dispor de recursos financeiros suficientes para arcar com custas processuais, despesas e honorários sem prejuízo do meu próprio sustento e de minha família.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{cliente.nome}}
CPF: {{cliente.cpf}}`,
  },
  {
    id: 'tpl-studio-decl-02',
    name: 'Declaração de Ciência e Veracidade Documental',
    category: 'declaracao',
    legalAreaCode: '',
    description: 'Confirmação do cliente quanto à autenticidade dos documentos entregues ao escritório.',
    purpose: 'Registrar entrega voluntária de documentos e responsabilidade pela veracidade das cópias.',
    bodyTemplate: `DECLARAÇÃO DE VERACIDADE E ENTREGA DE DOCUMENTOS

Eu, {{cliente.nome}}, CPF/CNPJ nº {{cliente.cpf}}, residente em {{cliente.endereco}}, DECLARO ter entregue a {{escritorio.nome}}, sob responsabilidade de {{advogado.nome}} ({{advogado.oab}}), os documentos descritos no atendimento desta data, afirmando que correspondem à realidade dos fatos narrados e comprometendo-me a informar imediatamente qualquer alteração cadastral ou fática superveniente.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{cliente.nome}}`,
  },
  {
    id: 'tpl-studio-decl-03',
    name: 'Declaração de Domicílio / Residência',
    category: 'declaracao',
    legalAreaCode: '',
    description: 'Declaração formal de residência atual para fins cadastrais ou processuais.',
    purpose: 'Comprovar endereço declarado na ausência de fatura em nome próprio.',
    bodyTemplate: `DECLARAÇÃO DE RESIDÊNCIA

Eu, {{cliente.nome}}, portador(a) do RG nº {{cliente.rg}} e inscrito(a) no CPF sob o nº {{cliente.cpf}}, DECLARO para os devidos fins que resido e mantenho domicílio no endereço {{cliente.endereco}}, responsabilizando-me pela exatidão da informação prestada.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{cliente.nome}}`,
  },

  // 4. Contratos (3)
  {
    id: 'tpl-studio-cont-01',
    name: 'Contrato de Prestação de Serviços Jurídicos Consultivos',
    category: 'contrato',
    legalAreaCode: 'empresarial',
    description: 'Estrutura para assessoria preventiva, análise contratual e consultoria jurídica.',
    purpose: 'Formalizar escopo consultivo, periodicidade, prazos de entrega e confidencialidade.',
    bodyTemplate: `CONTRATO DE PRESTAÇÃO DE SERVIÇOS JURÍDICOS CONSULTIVOS

CONTRATANTE: {{cliente.nome}}, CPF/CNPJ nº {{cliente.cpf}}, com endereço em {{cliente.endereco}}.
CONTRATADO: {{escritorio.nome}}, representado por {{advogado.nome}}, {{advogado.oab}}, com sede em {{escritorio.endereco}}, telefone {{escritorio.telefone}}.

1. DO OBJETO: Prestação de serviços de consultoria e assessoria jurídica estritamente delimitadas às demandas descritas no anexo técnico ou proposta vinculada, não compreendendo ações judiciais autônomas salvo contratação específica.

2. DA REMUNERAÇÃO: Pelos serviços ajustados, a Contratante pagará o valor de {{financeiro.honorarios}}, nas condições expressamente acordadas entre as partes.

3. DO SIGILO E PRIVACIDADE: As partes obrigam-se ao sigilo profissional e ao tratamento dos dados estritamente necessário à execução do mandato e ao cumprimento de obrigações legais.

4. DO FORO: Fica eleito o foro da Comarca de {{cidade}} para dirimir controvérsias decorrentes deste instrumento.

{{cidade}}, {{data.extenso}}.

_____________________________________________          _____________________________________________
{{cliente.nome}}                                       {{advogado.nome}} — {{advogado.oab}}`,
  },
  {
    id: 'tpl-studio-cont-02',
    name: 'Termo de Aditivo Contratual de Escopo',
    category: 'contrato',
    legalAreaCode: '',
    description: 'Instrumento para inclusão de novo processo, fase recursal ou demanda conexa.',
    purpose: 'Atualizar objeto contratual e remuneração sem refazer o contrato originário.',
    bodyTemplate: `TERMO ADITIVO AO CONTRATO DE SERVIÇOS ADVOCATÍCIOS

PARTES: {{cliente.nome}} (CPF/CNPJ {{cliente.cpf}}) e {{escritorio.nome}} ({{advogado.nome}} — {{advogado.oab}}).

CLÁUSULA PRIMEIRA — DO ADITAMENTO: As partes resolvem aditar o contrato anteriormente firmado para incluir a atuação no processo/demanda {{processo.numero}}, em trâmite perante {{processo.vara}} ({{processo.comarca}}).

CLÁUSULA SEGUNDA — DOS HONORÁRIOS ADICIONAIS: Ajustam o valor complementar de {{financeiro.honorarios}}, permanecendo inalteradas as demais cláusulas contratuais que não conflitarem com o presente aditivo.

{{cidade}}, {{data.extenso}}.

_____________________________________________          _____________________________________________
{{cliente.nome}}                                       {{advogado.nome}}`,
  },
  {
    id: 'tpl-studio-cont-03',
    name: 'Termo de Distrato e Encerramento Contratual',
    category: 'contrato',
    legalAreaCode: '',
    description: 'Formaliza encerramento consensual da prestação de serviços e devolução de documentos.',
    purpose: 'Registrar quitação de fases executadas e encerramento de vínculo contratual.',
    bodyTemplate: `TERMO DE DISTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS

PARTES: {{cliente.nome}} (CPF/CNPJ {{cliente.cpf}}, {{cliente.endereco}}) e {{escritorio.nome}}, representado por {{advogado.nome}} ({{advogado.oab}}).

1. ENCERRAMENTO: As partes dão por encerrado o contrato referente à demanda {{processo.numero}}, registrando ciência quanto ao estado atual do acompanhamento.

2. ACERTO E QUITAÇÃO: Ficam consignados os valores devidos ou quitados até a presente data conforme discriminado em anexo contábil próprio ({{financeiro.honorarios}}).

3. DOCUMENTOS: O(A) Contratante confirma ter recebido ou mantido acesso aos documentos originais confiados ao escritório.

{{cidade}}, {{data.extenso}}.

_____________________________________________          _____________________________________________
{{cliente.nome}}                                       {{advogado.nome}}`,
  },

  // 5. Honorários (3)
  {
    id: 'tpl-studio-hon-01',
    name: 'Contrato de Honorários Advocatícios (Contencioso)',
    category: 'honorarios',
    legalAreaCode: '',
    description: 'Contrato padrão para atuação judicial com honorários iniciais, de manutenção ou êxito.',
    purpose: 'Definir obrigações do cliente e do advogado, despesas processuais e honorários contratuais.',
    bodyTemplate: `CONTRATO DE HONORÁRIOS ADVOCATÍCIOS

CONTRATANTE: {{cliente.nome}}, {{cliente.nacionalidade}}, {{cliente.estado_civil}}, {{cliente.profissao}}, RG nº {{cliente.rg}}, CPF/CNPJ nº {{cliente.cpf}}, residente/sediado(a) em {{cliente.endereco}}.
CONTRATADO(A): {{advogado.nome}}, {{advogado.oab}}, {{escritorio.nome}}, com endereço em {{escritorio.endereco}}, telefone {{escritorio.telefone}}.

1. OBJETO: Atuação profissional na defesa dos interesses do(a) Contratante no processo/demanda {{processo.numero}} ({{processo.vara}} — {{processo.comarca}}).

2. HONORÁRIOS: Pelos serviços advocatícios pactuados, ajustam o valor de {{financeiro.honorarios}}, além de eventuais honorários sucumbenciais pertencentes ao patrono na forma da lei. Despesas com custas, emolumentos, perícias e deslocamentos correm por conta do(a) Contratante.

3. NATUREZA DA OBRIGAÇÃO: A atividade advocatícia constitui obrigação de meio, inexistindo garantia de resultado judicial.

{{cidade}}, {{data.extenso}}.

_____________________________________________          _____________________________________________
{{cliente.nome}}                                       {{advogado.nome}} — {{advogado.oab}}`,
  },
  {
    id: 'tpl-studio-hon-02',
    name: 'Proposta Formal de Honorários Advocatícios',
    category: 'honorarios',
    legalAreaCode: '',
    description: 'Documento pré-contratual apresentando escopo, etapas, prazos de validade e valores.',
    purpose: 'Submeter orçamento estruturado ao cliente antes da assinatura do contrato definitivo.',
    bodyTemplate: `PROPOSTA DE HONORÁRIOS ADVOCATÍCIOS

DESTINATÁRIO: {{cliente.nome}} (CPF/CNPJ: {{cliente.cpf}})
PROPONENTE: {{escritorio.nome}} • {{advogado.nome}} ({{advogado.oab}})

1. ESCOPO SUGERIDO: Estudo preliminar, análise documental e atuação estratégica na demanda submetida ao escritório em {{data.atual}}.

2. INVESTIMENTO PROPOSTO: {{financeiro.honorarios}} (condições a confirmar mediante assinatura contratual).

3. VALIDADE DA PROPOSTA: 15 (quinze) dias corridos a contar de {{data.atual}}. A presente proposta não implica constituição automática de mandato até formalização do contrato e procuração.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}} — {{advogado.oab}}`,
  },
  {
    id: 'tpl-studio-hon-03',
    name: 'Autorização de Destaque / Reserva de Honorários',
    category: 'honorarios',
    legalAreaCode: '',
    description: 'Autorização expressa do cliente para requerimento de destaque de honorários contratuais nos autos.',
    purpose: 'Permitir retenção direta quando prevista contratualmente e mediante juntada do contrato.',
    bodyTemplate: `AUTORIZAÇÃO DE DESTAQUE DE HONORÁRIOS CONTRATUAIS

Eu, {{cliente.nome}}, inscrito(a) no CPF/CNPJ sob o nº {{cliente.cpf}}, autorizo {{advogado.nome}} ({{advogado.oab}}), integrante de {{escritorio.nome}}, a requerer nos autos do processo nº {{processo.numero}} ({{processo.vara}} — {{processo.comarca}} / {{processo.tribunal}}) o destaque dos honorários contratuais convencionados ({{financeiro.honorarios}}), mediante juntada do respectivo contrato antes da expedição do alvará/requisição.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{cliente.nome}}`,
  },

  // 6. Peças processuais (3)
  {
    id: 'tpl-studio-peca-01',
    name: 'Estrutura de Petição Inicial (Esqueleto Forense)',
    category: 'peticao',
    legalAreaCode: 'civel',
    description: 'Esqueleto padronizado com endereçamento, qualificação, fatos, fundamentos e pedidos.',
    purpose: 'Base estruturada para redação técnica pelo advogado sem afirmações jurídicas pré-fabricadas.',
    bodyTemplate: `EXCELENTÍSSIMO(A) SENHOR(A) DOUTOR(A) JUIZ(A) DE DIREITO DA {{processo.vara}} DA COMARCA DE {{processo.comarca}}

{{cliente.nome}}, {{cliente.nacionalidade}}, {{cliente.estado_civil}}, {{cliente.profissao}}, portador(a) do RG nº {{cliente.rg}} e CPF/CNPJ nº {{cliente.cpf}}, residente em {{cliente.endereco}}, por seu(sua) advogado(a) que esta subscreve ({{advogado.nome}} — {{advogado.oab}}), com endereço profissional em {{escritorio.endereco}}, vem, respeitosamente, à presença de Vossa Excelência propor a presente demanda pelos fatos e fundamentos que passa a expor.

1. SÍNTESE FÁTICA
[Inserir cronologia verificada dos fatos e documentos comprobatórios anexos.]

2. FUNDAMENTOS JURÍDICOS
[Inserir fundamentação legal, doutrinária e jurisprudencial conferida pessoalmente pelo advogado responsável.]

3. DOS PEDIDOS E REQUERIMENTOS
Diante do exposto, requer a citação da parte adversa e a integral procedência dos pedidos formulados, com a produção das provas admitidas em direito.

Dá-se à causa o valor de {{financeiro.honorarios}}.

Termos em que,
Pede deferimento.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}}
{{advogado.oab}}`,
  },
  {
    id: 'tpl-studio-peca-02',
    name: 'Petição Intermediária de Juntada e Manifestação',
    category: 'peticao',
    legalAreaCode: '',
    description: 'Manifestação objetiva em processo já distribuído com referência CNJ completa.',
    purpose: 'Protocolo célere de documentos, comprovantes ou manifestação sobre despacho.',
    bodyTemplate: `EXCELENTÍSSIMO(A) SENHOR(A) DOUTOR(A) JUIZ(A) DE DIREITO DA {{processo.vara}} DA COMARCA DE {{processo.comarca}} ({{processo.tribunal}})

Processo nº {{processo.numero}}

{{cliente.nome}}, já devidamente qualificado(a) nos autos do processo em epígrafe, por intermédio de seu(sua) advogado(a) subscrito(a), vem respeitosamente requerer a juntada dos documentos anexos e manifestar-se nos seguintes termos:

1. SÍNTESE DO ATO
[Descrever objetivamente o objeto do cumprimento do despacho ou esclarecimento prestado.]

2. REQUERIMENTO
Requer o recebimento da presente manifestação e o regular prosseguimento do feito.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}} — {{advogado.oab}}`,
  },
  {
    id: 'tpl-studio-peca-03',
    name: 'Requerimento de Habilitação e Intimação Exclusiva',
    category: 'peticao',
    legalAreaCode: '',
    description: 'Petição de ingresso nos autos com pedido expresso de cadastro para futuras publicações.',
    purpose: 'Habilitar patrono constituído e requerer direcionamento exclusivo das intimações.',
    bodyTemplate: `EXCELENTÍSSIMO(A) SENHOR(A) DOUTOR(A) JUIZ(A) DE DIREITO DA {{processo.vara}} DA COMARCA DE {{processo.comarca}}

Processo nº {{processo.numero}}

{{cliente.nome}}, por seu(sua) advogado(a) ora constituído(a) conforme procuração anexa, requer a Vossa Excelência a habilitação nos autos do patrono {{advogado.nome}}, inscrito(a) na {{advogado.oab}}, integrante de {{escritorio.nome}}, determinando-se que todas as publicações e intimações sejam realizadas exclusivamente em seu nome.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}} — {{advogado.oab}}`,
  },

  // 7. Requerimentos (3)
  {
    id: 'tpl-studio-req-01',
    name: 'Requerimento Administrativo de Cópia Integral / Certidão',
    category: 'requerimento',
    legalAreaCode: 'administrativo',
    description: 'Solicitação formal de vista, acesso integral ou certidão de procedimento.',
    purpose: 'Garantir acesso documentado a autos administrativos ou registros públicos.',
    bodyTemplate: `REQUERIMENTO DE CÓPIA INTEGRAL / CERTIDÃO ADMINISTRATIVA

Ao Órgão / Setor Responsável: {{processo.tribunal}} / {{processo.vara}}

{{cliente.nome}}, CPF/CNPJ nº {{cliente.cpf}}, residente em {{cliente.endereco}}, representado(a) por {{advogado.nome}} ({{advogado.oab}}), vem requerer o fornecimento de cópia integral e/ou certidão circunstanciada referente ao procedimento nº {{processo.numero}}, para fins de exercício regular de direitos e conferência documental.

Contatos para retorno: {{escritorio.telefone}} • {{escritorio.endereco}}.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}} — {{advogado.oab}}`,
  },
  {
    id: 'tpl-studio-req-02',
    name: 'Requerimento de Expedição de Alvará / Transferência',
    category: 'requerimento',
    legalAreaCode: '',
    description: 'Requerimento para levantamento ou transferência bancária de valores incontroversos.',
    purpose: 'Instruir pedido de liberação financeira após verificação dos dados bancários nos autos.',
    bodyTemplate: `REQUERIMENTO DE EXPEDIÇÃO DE ALVARÁ JUDICIAL

Processo nº {{processo.numero}} — {{processo.vara}} ({{processo.comarca}})

{{cliente.nome}}, por seu(sua) advogado(a) {{advogado.nome}} ({{advogado.oab}}), requer a expedição de alvará / transferência eletrônica relativa aos valores depositados em conta judicial vinculada ao feito, observados os dados bancários verificados e anexados sob responsabilidade da parte requerente.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}} — {{advogado.oab}}`,
  },
  {
    id: 'tpl-studio-req-03',
    name: 'Requerimento de Desarquivamento de Processo',
    category: 'requerimento',
    legalAreaCode: '',
    description: 'Pedido simples de desarquivamento para vistas, cumprimento ou extração de certidão.',
    purpose: 'Movimentar autos arquivados junto à secretaria judicial ou arquivo central.',
    bodyTemplate: `REQUERIMENTO DE DESARQUIVAMENTO DE AUTOS

Processo nº {{processo.numero}} — {{processo.vara}} de {{processo.comarca}}

{{cliente.nome}}, por seu(sua) patrono(a) {{advogado.nome}} ({{advogado.oab}}), requer o desarquivamento dos autos acima identificados pelo prazo legal para vista, extração de cópias e adoção das providências pertinentes.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}} — {{advogado.oab}}`,
  },

  // 8. Notificações extrajudiciais (3)
  {
    id: 'tpl-studio-not-01',
    name: 'Notificação Extrajudicial para Cumprimento de Obrigação',
    category: 'notificar',
    legalAreaCode: 'civel',
    description: 'Interpelação formal fixando prazo razoável para cumprimento ou resposta escrita.',
    purpose: 'Constituir prova prévia de comunicação e buscar composição amigável.',
    bodyTemplate: `NOTIFICAÇÃO EXTRAJUDICIAL

NOTIFICANTE: {{cliente.nome}}, CPF/CNPJ nº {{cliente.cpf}}, residente/sediado(a) em {{cliente.endereco}}.
NOTIFICADO(A): [Inserir nome completo e endereço conferido do destinatário].

Por intermédio de seu(sua) advogado(a) {{advogado.nome}} ({{advogado.oab}}), integrante de {{escritorio.nome}} ({{escritorio.endereco}}, telefone {{escritorio.telefone}}), o(a) Notificante comunica formalmente a ocorrência dos fatos descritos a seguir e CONCEDE o prazo de [definir prazo em dias] para cumprimento da obrigação ou apresentação de resposta escrita no endereço profissional acima indicado.

1. DESCRIÇÃO OBJETIVA DO FATO
[Descrever contrato, obrigação pendente e documentos que amparam a notificação.]

2. PROVIDÊNCIA SOLICITADA
[Detalhar exatamente a obrigação esperada.]

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}} — {{advogado.oab}}`,
  },
  {
    id: 'tpl-studio-not-02',
    name: 'Notificação de Rescisão Contratual Amigável / Unilateral',
    category: 'notificar',
    legalAreaCode: 'empresarial',
    description: 'Comunicação formal de aviso prévio ou denúncia contratual com protocolo.',
    purpose: 'Documentar manifestação de vontade rescisória respeitando prazos pactuados.',
    bodyTemplate: `NOTIFICAÇÃO DE RESCISÃO CONTRATUAL

NOTIFICANTE: {{cliente.nome}}, CPF/CNPJ nº {{cliente.cpf}}, {{cliente.endereco}}.

Serve a presente notificação para formalizar a intenção de rescindir o vínculo contratual anteriormente ajustado entre as partes, observando-se o aviso prévio contratualmente estipulado e a necessidade de apuração final de haveres/obrigações pendentes até a data efetiva de encerramento.

Para tratativas e devolução de documentos/bens: {{escritorio.nome}} — {{escritorio.telefone}}.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}} — {{advogado.oab}}`,
  },
  {
    id: 'tpl-studio-not-03',
    name: 'Contranotificação Extrajudicial de Resposta',
    category: 'notificar',
    legalAreaCode: '',
    description: 'Resposta técnica e documentada a notificação extrajudicial recebida pelo cliente.',
    purpose: 'Responder pontualmente alegações extrajudiciais preservando direitos do notificado.',
    bodyTemplate: `CONTRANOTIFICAÇÃO EXTRAJUDICIAL

CONTRANOTIFICANTE: {{cliente.nome}}, CPF/CNPJ nº {{cliente.cpf}}, representado(a) por {{advogado.nome}} ({{advogado.oab}}) — {{escritorio.nome}}.

Em resposta à notificação recebida em [data de recebimento], o(a) Contranotificante apresenta seus esclarecimentos objetivos quanto aos fatos apontados, refutando eventuais imputações incompatíveis com a realidade documental e colocando-se à disposição para esclarecimentos por meio do canal profissional {{escritorio.telefone}}.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}} — {{advogado.oab}}`,
  },

  // 9. Documentos administrativos (3)
  {
    id: 'tpl-studio-adm-01',
    name: 'Protocolo de Recebimento e Devolução de Documentos Físicos',
    category: 'administrativo',
    legalAreaCode: '',
    description: 'Recibo detalhado listando documentos entregues ou restituídos ao cliente.',
    purpose: 'Garantir rastreabilidade na custódia e devolução de originais físicos.',
    bodyTemplate: `PROTOCOLO DE RECEBIMENTO E RESTITUIÇÃO DE DOCUMENTOS

CLIENTE: {{cliente.nome}} • CPF/CNPJ: {{cliente.cpf}}
ESCRITÓRIO: {{escritorio.nome}} • Responsável: {{advogado.nome}} ({{advogado.oab}})

Relação discriminada dos documentos conferidos nesta data ({{data.atual}}):
1. [Item 1 — especificar se original ou cópia simples]
2. [Item 2]
3. [Item 3]

Observações de integridade: conferido presencialmente pelas partes abaixo assinadas.

{{cidade}}, {{data.extenso}}.

_____________________________________________          _____________________________________________
Entregue por                                           Recebido por`,
  },
  {
    id: 'tpl-studio-adm-02',
    name: 'Carta de Apresentação de Preposto ou Representante',
    category: 'administrativo',
    legalAreaCode: 'trabalhista',
    description: 'Instrumento de credenciamento de preposto para audiência ou diligência administrativa.',
    purpose: 'Comprovar autorização da pessoa jurídica/cliente para comparecimento de preposto.',
    bodyTemplate: `CARTA DE PREPOSIÇÃO

OUTORGANTE: {{cliente.nome}}, inscrito(a) no CPF/CNPJ sob o nº {{cliente.cpf}}, com sede/endereço em {{cliente.endereco}}.

Pelo presente instrumento, designa o(a) Sr(a). [Nome e CPF do Preposto] para representá-lo(a) na qualidade de PREPOSTO(A) na audiência/ato designado no processo nº {{processo.numero}}, perante a {{processo.vara}} de {{processo.comarca}}, com poderes para prestar depoimento, esclarecer fatos e firmar acordos se expressamente autorizado(a).

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{cliente.nome}}`,
  },
  {
    id: 'tpl-studio-adm-03',
    name: 'Ofício Institucional de Solicitação de Informações',
    category: 'administrativo',
    legalAreaCode: '',
    description: 'Comunicação formal endereçada a empresas, bancos, hospitais ou instituições.',
    purpose: 'Solicitar prontuários, extratos ou esclarecimentos em nome do constituinte.',
    bodyTemplate: `OFÍCIO DE SOLICITAÇÃO DE INFORMAÇÕES E DOCUMENTOS

À Instituição Destinatária: [Nome do setor/instituição]
Referência: Interesse de {{cliente.nome}} (CPF/CNPJ {{cliente.cpf}})

Na condição de advogado(a) devidamente constituído(a) por {{cliente.nome}} conforme procuração anexa, {{advogado.nome}} ({{advogado.oab}}), integrante de {{escritorio.nome}} ({{escritorio.endereco}}, {{escritorio.telefone}}), solicita o encaminhamento de cópia dos registros/documentos relativos ao(à) titular para instrução de atendimento regular.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{advogado.nome}} — {{advogado.oab}}`,
  },

  // 10. Documentos financeiros (3)
  {
    id: 'tpl-studio-fin-01',
    name: 'Recibo de Pagamento de Honorários Advocatícios',
    category: 'financeiro',
    legalAreaCode: '',
    description: 'Comprovante nominal de quitação total ou parcelada de honorários.',
    purpose: 'Emitir recibo padronizado vinculado ao cliente e processo/atendimento.',
    bodyTemplate: `RECIBO DE HONORÁRIOS ADVOCATÍCIOS

RECEBEMOS de {{cliente.nome}}, inscrito(a) no CPF/CNPJ sob o nº {{cliente.cpf}}, a importância de {{financeiro.honorarios}}, referente ao pagamento de honorários advocatícios vinculados ao processo/atendimento {{processo.numero}}, dando quitação exclusivamente quanto ao valor ora recebido.

Emitido por {{escritorio.nome}} — Responsável técnico: {{advogado.nome}} ({{advogado.oab}}).
Endereço: {{escritorio.endereco}} • Telefone: {{escritorio.telefone}}.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{escritorio.nome}}
{{advogado.nome}} — {{advogado.oab}}`,
  },
  {
    id: 'tpl-studio-fin-02',
    name: 'Demonstrativo de Prestação de Contas ao Cliente',
    category: 'financeiro',
    legalAreaCode: '',
    description: 'Relatório transparente de valores recebidos, custas reembolsadas, honorários e saldo.',
    purpose: 'Documentar prestação de contas após levantamento judicial ou recebimento de acordo.',
    bodyTemplate: `PRESTAÇÃO DE CONTAS — REPASSE E HONORÁRIOS

CLIENTE: {{cliente.nome}} (CPF/CNPJ: {{cliente.cpf}})
PROCESSO / REFERÊNCIA: {{processo.numero}} ({{processo.comarca}} / {{processo.vara}})
RESPONSÁVEL: {{advogado.nome}} ({{advogado.oab}}) — {{escritorio.nome}}

1. RESUMO FINANCEIRO DECLARADO EM {{data.atual}}
- Valor bruto apurado/levantado: [Inserir valor verificado no comprovante bancário]
- Honorários contratuais pactuados: {{financeiro.honorarios}}
- Reembolso de custas comprovadas: [Inserir somente se aplicável com recibos anexos]
- Saldo líquido transferido ao cliente: [Inserir valor líquido e comprovante anexo]

2. ANEXOS: Seguem anexos os respectivos comprovantes de transferência e guias.

{{cidade}}, {{data.extenso}}.

_____________________________________________          _____________________________________________
{{advogado.nome}} — {{advogado.oab}}                  Ciente: {{cliente.nome}}`,
  },
  {
    id: 'tpl-studio-fin-03',
    name: 'Recibo de Adiantamento para Custas e Despesas',
    category: 'financeiro',
    legalAreaCode: '',
    description: 'Comprovante específico de recebimento de provisão para custas judiciais/emolumentos.',
    purpose: 'Separar contabilmente provisão de custas processuais da remuneração de honorários.',
    bodyTemplate: `RECIBO DE PROVISÃO PARA CUSTAS E DESPESAS PROCESSUAIS

Recebemos de {{cliente.nome}} (CPF/CNPJ {{cliente.cpf}}) o valor de {{financeiro.honorarios}} a título de ADIANTAMENTO PARA CUSTAS E DESPESAS relativas ao processo/ato {{processo.numero}}, comprometendo-se {{escritorio.nome}} a apresentar as respectivas guias e comprovantes de recolhimento.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{escritorio.nome}} — {{advogado.nome}}`,
  },

  // 11. Fichas de atendimento (3)
  {
    id: 'tpl-studio-atend-01',
    name: 'Ficha de Atendimento Inicial e Triagem Jurídica',
    category: 'atendimento',
    legalAreaCode: '',
    description: 'Formulário completo de entrevista inicial, dados pessoais, fatos e documentos.',
    purpose: 'Padronizar coleta de informações no primeiro atendimento do cliente.',
    bodyTemplate: `FICHA DE ATENDIMENTO INICIAL

DATA DO ATENDIMENTO: {{data.atual}} • CIDADE: {{cidade}}
ADVOGADO(A) RESPONSÁVEL: {{advogado.nome}} ({{advogado.oab}}) — {{escritorio.nome}}

1. QUALIFICAÇÃO DO CLIENTE
- Nome completo: {{cliente.nome}}
- CPF/CNPJ: {{cliente.cpf}} • RG: {{cliente.rg}}
- Nacionalidade: {{cliente.nacionalidade}} • Estado civil: {{cliente.estado_civil}}
- Profissão: {{cliente.profissao}}
- Endereço: {{cliente.endereco}}

2. SÍNTESE DO RELATO E PROVAS EXISTENTES
[Registrar cronologia fática, nomes das partes envolvidas e testemunhas, se houver.]

3. DOCUMENTOS SOLICITADOS E PRÓXIMOS PASSOS
[Listar documentos pendentes de entrega pelo cliente e encaminhamento inicial.]

_____________________________________________
{{cliente.nome}} (Confirmação de dados)`,
  },
  {
    id: 'tpl-studio-atend-02',
    name: 'Ata de Reunião e Alinhamento Estratégico com Cliente',
    category: 'atendimento',
    legalAreaCode: '',
    description: 'Registro objetivo de deliberações, riscos informados e decisões tomadas em reunião.',
    purpose: 'Documentar orientações prestadas e autorizações dadas pelo cliente.',
    bodyTemplate: `ATA DE REUNIÃO COM CLIENTE

DATA: {{data.atual}} • LOCAL: {{escritorio.nome}} ({{escritorio.endereco}})
CLIENTE: {{cliente.nome}} (CPF/CNPJ {{cliente.cpf}})
PROCESSO/CASO: {{processo.numero}} • ADVOGADO(A): {{advogado.nome}} ({{advogado.oab}})

1. PAUTA ABORDADA: Esclarecimentos sobre andamento, riscos processuais e opções estratégicas.
2. DECISÕES E PENDÊNCIAS DEFINIDAS:
- [Registrar decisão consensual 1]
- [Registrar providência 2]

{{cidade}}, {{data.extenso}}.

_____________________________________________          _____________________________________________
{{cliente.nome}}                                       {{advogado.nome}}`,
  },
  {
    id: 'tpl-studio-atend-03',
    name: 'Ficha de Entrevista Previdenciária / Trabalhista',
    category: 'atendimento',
    legalAreaCode: 'previdenciario',
    description: 'Roteiro estruturado para coleta de vínculos, períodos e histórico contributivo/laboral.',
    purpose: 'Evitar omissões cadastrais na triagem de demandas previdenciárias ou trabalhistas.',
    bodyTemplate: `FICHA COMPLEMENTAR DE ENTREVISTA (VÍNCULOS E HISTÓRICO)

CLIENTE: {{cliente.nome}} • CPF: {{cliente.cpf}} • Profissão declarada: {{cliente.profissao}}
ATENDIMENTO EM: {{data.atual}} por {{advogado.nome}} ({{advogado.oab}})

1. HISTÓRICO DE VÍNCULOS / ATIVIDADES: [Listar períodos, empregadores/atividades e documentos (CTPS/CNIS/PPP).]
2. BENEFÍCIOS ANTERIORES OU REQUERIMENTOS ADMINISTRATIVOS: [Informar NB/protocolo se existir.]
3. OBSERVAÇÕES DE SAÚDE / CARÊNCIA / DEPENDENTES: [Preencher conforme entrevista presencial.]`,
  },

  // 12. Relatórios (3)
  {
    id: 'tpl-studio-rel-01',
    name: 'Relatório Executivo de Andamento Processual ao Cliente',
    category: 'relatorio',
    legalAreaCode: '',
    description: 'Boletim claro em linguagem acessível relatando fase atual, último ato e próximo passo.',
    purpose: 'Manter comunicação transparente e periódica com o cliente.',
    bodyTemplate: `RELATÓRIO DE ANDAMENTO PROCESSUAL

DESTINATÁRIO: {{cliente.nome}} • CPF/CNPJ: {{cliente.cpf}}
PROCESSO Nº: {{processo.numero}}
ÓRGÃO / COMARCA: {{processo.vara}} — {{processo.comarca}} ({{processo.tribunal}})
RESPONSÁVEL: {{advogado.nome}} ({{advogado.oab}}) — {{escritorio.nome}}

1. SITUAÇÃO ATUAL (EM {{data.atual}}):
[Descrever em linguagem objetiva a etapa atual do processo.]

2. ÚLTIMAS MOVIMENTAÇÕES RELEVANTES:
[Listar atos recentes confirmados diretamente nos autos.]

3. PRÓXIMAS ETAPAS PREVISTAS:
[Informar o que se aguarda do juízo, da parte contrária ou do cliente.]

{{cidade}}, {{data.extenso}}.`,
  },
  {
    id: 'tpl-studio-rel-02',
    name: 'Relatório Técnico de Parecer / Viabilidade Preliminar',
    category: 'relatorio',
    legalAreaCode: '',
    description: 'Análise jurídica interna ou externa sobre riscos, documentação necessária e caminhos possíveis.',
    purpose: 'Apresentar diagnóstico jurídico fundamentado antes de ajuizamento ou recurso.',
    bodyTemplate: `PARECER / RELATÓRIO DE ANÁLISE DE VIABILIDADE

INTERESSADO(A): {{cliente.nome}} (CPF/CNPJ {{cliente.cpf}})
ELABORAÇÃO: {{advogado.nome}} ({{advogado.oab}}) — {{escritorio.nome}}
DATA: {{data.atual}}

1. OBJETO DA CONSULTA: Análise documental e de riscos acerca da demanda apresentada.
2. DOCUMENTAÇÃO EXAMINADA: [Listar documentos efetivamente analisados.]
3. PONTOS DE ATENÇÃO E RISCOS IDENTIFICADOS: [Apresentar cenário realista sem promessa de resultado.]
4. CONCLUSÃO E ENCAMINHAMENTO RECOMENDADO: [Recomendar medida judicial, extrajudicial ou complementação de provas.]`,
  },
  {
    id: 'tpl-studio-rel-03',
    name: 'Relatório de Encerramento e Arquivamento de Caso',
    category: 'relatorio',
    legalAreaCode: '',
    description: 'Síntese conclusiva registrando trânsito em julgado, cumprimento ou acordo final.',
    purpose: 'Documentar fechamento técnico e financeiro de dossiê no escritório.',
    bodyTemplate: `RELATÓRIO DE ENCERRAMENTO DE CASO / PROCESSO

CLIENTE: {{cliente.nome}} • PROCESSO: {{processo.numero}} ({{processo.comarca}} / {{processo.tribunal}})
DATA DE FECHAMENTO: {{data.atual}} • RESPONSÁVEL: {{advogado.nome}} ({{advogado.oab}})

1. DESFECHO FINAL VERIFICADO: [Acordo homologado / Sentença transitada / Extinção / Arquivamento.]
2. CONFERÊNCIA DE PENDÊNCIAS: [Confirmar ausência de prazos abertos, valores pendentes ou documentos originais retidos.]`,
  },

  // 13. Checklists (3)
  {
    id: 'tpl-studio-chk-01',
    name: 'Checklist Documental de Ingresso de Ação Judicial',
    category: 'checklist',
    legalAreaCode: '',
    description: 'Lista de verificação pré-protocolo para evitar emendas à inicial por falta de anexos.',
    purpose: 'Conferência rápida de procuração, documentos pessoais, provas e custas/gratuidade.',
    bodyTemplate: `CHECKLIST PRÉ-PROTOCOLO DE AÇÃO JUDICIAL

CLIENTE: {{cliente.nome}} (CPF/CNPJ {{cliente.cpf}}) • DATA: {{data.atual}}
RESPONSÁVEL: {{advogado.nome}} ({{advogado.oab}})

[ ] Documento oficial de identificação (RG/CNH) legível e atualizado
[ ] Comprovante de CPF/CNPJ regular
[ ] Comprovante de endereço atualizado em nome do cliente ou declaração assinada ({{cliente.endereco}})
[ ] Procuração ad judicia assinada pelo(a) outorgante
[ ] Contrato de honorários assinado pelas partes
[ ] Declaração de hipossuficiência ou guia de custas iniciais recolhida
[ ] Documentos probatórios essenciais digitalizados e legíveis
[ ] Revisão final de competência ({{processo.comarca}} / {{processo.vara}}) e pedidos`,
  },
  {
    id: 'tpl-studio-chk-02',
    name: 'Checklist de Preparação para Audiência',
    category: 'checklist',
    legalAreaCode: '',
    description: 'Conferência prévia de intimação de testemunhas, link virtual, documentos e alinhamento.',
    purpose: 'Garantir preparação completa até 48h antes do ato.',
    bodyTemplate: `CHECKLIST DE PREPARAÇÃO PARA AUDIÊNCIA

PROCESSO Nº: {{processo.numero}} — {{processo.vara}} ({{processo.comarca}})
CLIENTE: {{cliente.nome}} • PATRONO: {{advogado.nome}} ({{advogado.oab}})

[ ] Conferir modalidade da audiência (presencial ou videoconferência) e horário oficial
[ ] Confirmar envio do aviso e comparecimento do(a) cliente ({{cliente.nome}})
[ ] Verificar rol e intimação tempestiva das testemunhas, quando aplicável
[ ] Separar documentos originais ou PDFs indexados para exibição rápida
[ ] Revisar parâmetros aceitáveis de acordo previamente autorizados pelo cliente`,
  },
  {
    id: 'tpl-studio-chk-03',
    name: 'Checklist de Conferência de Publicação e Prazos',
    category: 'checklist',
    legalAreaCode: '',
    description: 'Roteiro de auditoria humana antes da confirmação definitiva de prazo processual.',
    purpose: 'Reforçar validação humana obrigatória de datas, feriados locais e destinatário.',
    bodyTemplate: `CHECKLIST DE CONFERÊNCIA HUMANA DE PRAZO PROCESSUAL

PROCESSO Nº: {{processo.numero}} ({{processo.tribunal}} / {{processo.comarca}})
RESPONSÁVEL: {{advogado.nome}} ({{advogado.oab}}) • DATA: {{data.atual}}

[ ] Conferir inteiro teor do despacho/decisão/sentença diretamente nos autos oficiais
[ ] Validar data exata da disponibilização vs publicação no Diário Oficial ou PJe/e-Proc
[ ] Conferir regime de contagem aplicável (dias úteis x dias corridos) e termo inicial
[ ] Verificar feriados nacionais, estaduais, municipais e portarias de suspensão da comarca de {{processo.comarca}}
[ ] Confirmar protocolo tempestivo antes do termo final`,
  },

  // 14. Termos e acordos (3)
  {
    id: 'tpl-studio-term-01',
    name: 'Termo de Consentimento e Tratamento de Dados (LGPD)',
    category: 'termo_acordo',
    legalAreaCode: '',
    description: 'Ciência transparente sobre finalidade do tratamento local, sigilo e direitos do titular.',
    purpose: 'Adequação à LGPD no relacionamento entre cliente e escritório.',
    bodyTemplate: `TERMO DE CIÊNCIA E TRATAMENTO DE DADOS PESSOAIS (LGPD)

TITULAR: {{cliente.nome}}, inscrito(a) no CPF sob o nº {{cliente.cpf}}, residente em {{cliente.endereco}}.
CONTROLADOR: {{escritorio.nome}}, representado por {{advogado.nome}} ({{advogado.oab}}), {{escritorio.endereco}}, {{escritorio.telefone}}.

1. FINALIDADE: Os dados pessoais e documentos entregues serão tratados estritamente para execução de serviços jurídicos contratados, cumprimento de obrigações legais/regulatórias e exercício regular de direitos em processos judiciais ou administrativos.

2. SIGILO E GUARDA: Os arquivos permanecem sob controle exclusivo do escritório em ambiente protegido, não sendo compartilhados com terceiros estranhos ao atendimento sem base legal ou autorização expressa.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{cliente.nome}}`,
  },
  {
    id: 'tpl-studio-term-02',
    name: 'Minuta de Termo de Acordo Extrajudicial',
    category: 'termo_acordo',
    legalAreaCode: 'civel',
    description: 'Instrumento de transação amigável com obrigações, datas, forma de pagamento e quitação.',
    purpose: 'Formalizar composição extrajudicial clara entre partes assistidas.',
    bodyTemplate: `TERMO DE ACORDO EXTRAJUDICIAL

PRIMEIRA ACORDANTE: {{cliente.nome}}, CPF/CNPJ nº {{cliente.cpf}}, residente/sediada em {{cliente.endereco}}, assistida por {{advogado.nome}} ({{advogado.oab}}).
SEGUNDA ACORDANTE: [Qualificação completa e verificada da outra parte].

1. OBJETO DA TRANSAÇÃO: As partes resolvem compor amigavelmente a pendência relativa a [descrever objeto exato], mediante concessões recíprocas.

2. OBRIGAÇÕES E PAGAMENTO: O valor acordado de {{financeiro.honorarios}} será adimplido conforme cronograma e conta bancária verificada expressamente indicada pelas partes.

3. QUITAÇÃO E INADIMPLEMENTO: Cumprida integralmente a obrigação, opera-se quitação estritamente quanto ao objeto deste termo. O descumprimento sujeita a parte inadimplente às medidas cabíveis, preservado o título executivo quando preenchidos os requisitos legais.

{{cidade}}, {{data.extenso}}.

_____________________________________________          _____________________________________________
{{cliente.nome}}                                       Segunda Acordante`,
  },
  {
    id: 'tpl-studio-term-03',
    name: 'Termo de Ciência de Riscos Processuais e Custas',
    category: 'termo_acordo',
    legalAreaCode: '',
    description: 'Ciência formal do cliente sobre sucumbência, perícias, prazos e obrigação de meio.',
    purpose: 'Registrar transparência sobre ônus financeiros eventuais do processo.',
    bodyTemplate: `TERMO DE CIÊNCIA DE RISCOS PROCESSUAIS

Eu, {{cliente.nome}}, CPF/CNPJ nº {{cliente.cpf}}, DECLARO ter sido devidamente esclarecido(a) por {{advogado.nome}} ({{advogado.oab}}), integrante de {{escritorio.nome}}, acerca de:
1. A atividade advocatícia é obrigação de meio e depende de apreciação judicial e provas produzidas;
2. Caso o pedido de gratuidade não seja deferido ou haja sucumbência, podem incidir custas, despesas periciais e honorários sucumbenciais conforme decisão judicial;
3. Comprometo-me a manter atualizados endereço ({{cliente.endereco}}), telefone e documentos junto ao escritório.

{{cidade}}, {{data.extenso}}.

_____________________________________________
{{cliente.nome}}`,
  },
];

export const SYSTEM_DOCUMENT_KITS: readonly SystemDocumentKitSeed[] = [
  {
    id: 'kit-sys-atendimento-inicial',
    name: 'Kit de Atendimento Inicial',
    description:
      'Conjunto essencial para contratação: Ficha de Atendimento, Procuração Ad Judicia, Declaração de Hipossuficiência e Termo LGPD.',
    category: 'atendimento',
    templateIds: [
      'tpl-studio-atend-01',
      'tpl-studio-proc-01',
      'tpl-studio-decl-01',
      'tpl-studio-term-01',
    ],
  },
  {
    id: 'kit-sys-financeiro',
    name: 'Kit Financeiro e Honorários',
    description:
      'Documentos financeiros padronizados: Contrato de Honorários, Recibo de Honorários e Prestação de Contas.',
    category: 'financeiro',
    templateIds: [
      'tpl-studio-hon-01',
      'tpl-studio-fin-01',
      'tpl-studio-fin-02',
    ],
  },
  {
    id: 'kit-sys-administrativo',
    name: 'Kit Administrativo e Protocolo',
    description:
      'Documentos de apoio operacional: Procuração Administrativa, Protocolo de Documentos e Declaração de Veracidade.',
    category: 'administrativo',
    templateIds: [
      'tpl-studio-proc-03',
      'tpl-studio-adm-01',
      'tpl-studio-decl-02',
    ],
  },
];
