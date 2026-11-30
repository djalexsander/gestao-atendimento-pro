import type { CompanyRole } from "../lib/types";

// Regras de acesso por papel e de redirecionamento das rotas. Sem React e sem
// dependências de runtime, de propósito: as decisões ficam aqui (testáveis à parte) e os
// guards em routeGuards.tsx só as aplicam. A proteção dos DADOS é do backend (RLS); estas
// regras só decidem para onde a tela vai.

export type OperationalArea = "atendimento" | "balcao" | "caixa" | "producao" | "abertos" | "pedidos" | "etiquetas" | "delivery" | "whatsapp";

export type GuardedRoute =
  | "guest" // /login, /cadastro, /funcionario: só para quem NÃO tem sessão
  | "root" // "/": só encaminha
  | "onboarding" // /onboarding: só para conta normal que ainda não tem empresa
  | "disabled" // /acesso-desativado
  | "app" // /app/*: Administrativo (owner/admin)
  | OperationalArea; // /operacional/atendimento, /operacional/caixa, /operacional/producao, /operacional/atendimentos-abertos, /operacional/pedidos

export const OPERATIONAL_PATH: Record<OperationalArea, string> = {
  atendimento: "/operacional/atendimento",
  balcao: "/operacional/balcao",
  caixa: "/operacional/caixa",
  producao: "/operacional/producao",
  abertos: "/operacional/atendimentos-abertos",
  pedidos: "/operacional/pedidos",
  etiquetas: "/operacional/etiquetas",
  delivery: "/operacional/delivery",
  whatsapp: "/operacional/whatsapp",
};
// Variante das telas compartilhadas de atendimento (painel de comandas/mesas e tela de pedidos). Cada uma aponta para a
// SUA área: é isso que mantém Atendimento, Caixa e Balcão cada um na própria rota (sem redirecionar para outra área).
// Só "cashier" tem as ênfases e os recursos financeiros do Caixa; "counter" (Balcão) e "attendant" não têm nenhum.
export type ServiceVariant = "attendant" | "cashier" | "counter";
// SEPARAÇÃO Caixa × Balcão (v1.0.20): só a variante "cashier" (Caixa) tem recursos financeiros (receber, fechar conta, pagamentos parciais,
// estorno, caixa). Atendimento e Balcão lançam e consultam pedidos; a UI e os handlers consultam esta regra, não só escondem botões.
export const variantHasFinance = (variant: ServiceVariant): boolean => variant === "cashier";
// Papel efetivo para o indicador de pagamento: fora do Caixa vê-se SÓ o status (nunca valores), mesmo para owner/admin/cashier.
export function financeRoleFor<R extends string | null | undefined>(variant: ServiceVariant, role: R): R | "attendant" {
  if (variantHasFinance(variant) || !role) return role;
  return role === "owner" || role === "admin" || role === "cashier" ? "attendant" : role;
}
export const VARIANT_AREA: Record<ServiceVariant, OperationalArea> = {
  attendant: "atendimento",
  cashier: "caixa",
  counter: "balcao",
};
export const DISABLED_ACCESS_PATH = "/acesso-desativado";
export const EMPLOYEE_LOGIN_PATH = "/funcionario";
export const ADMIN_LOGIN_PATH = "/login";
export const ADMIN_HOME_PATH = "/app";
export const ONBOARDING_PATH = "/onboarding";

// Área operacional de cada papel nesta etapa (landing): attendant → Atendimento, cashier → Caixa /
// Balcão. owner e admin pousam no app administrativo; de lá entram no Caixa e no Balcão (itens separados) pelo menu
// (ver AREA_ROLES abaixo). Ampliar o acesso (ex.: caixa também em Atendimento) é decisão de produto.
const ROLE_AREA: Partial<Record<CompanyRole, OperationalArea>> = {
  attendant: "atendimento",
  // Balcão (v1.0.21): pousa no Balcão; também abre Atendimento e Produção (AREA_ROLES), nunca Caixa nem financeiro.
  counter: "balcao",
  cashier: "caixa",
  production: "producao",
  // Entregador: pousa na tela Delivery, já filtrada pelo banco para os pedidos atribuídos a ele.
  courier: "delivery",
};

export function operationalAreaOf(role: CompanyRole): OperationalArea | null {
  return ROLE_AREA[role] ?? null;
}

// Quem PODE abrir cada rota operacional. O Caixa também é aberto por owner e admin
// (menu Operacional → Caixa do Administrativo): é a MESMA tela do cashier. Atendimento
// segue só do attendant. A landing de cada papel (operationalAreaOf) não muda.
const AREA_ROLES: Record<OperationalArea, readonly CompanyRole[]> = {
  atendimento: ["attendant", "counter"],
  // Balcão (atendimento e lançamento de pedidos, sem financeiro): rota NOVA e ainda sem links, menu nem landing
  // (Etapa A da separação Caixa/Balcão). Quem atende abre; o banco confere de novo em cada RPC.
  balcao: ["counter", "cashier", "owner", "admin"],
  caixa: ["cashier", "owner", "admin"],
  // Produção / Cozinha (KDS): o papel production e, pelo menu Operacional do Administrativo, owner/admin.
  producao: ["production", "counter", "owner", "admin"],
  // Comandas / Mesas abertas: painel de leitura da operação; produção fica de fora.
  abertos: ["attendant", "cashier", "owner", "admin"],
  // Pedidos (histórico operacional de consulta): mesmos papéis; produção fica de fora.
  pedidos: ["attendant", "cashier", "owner", "admin"],
  // Etiquetas e impressão livre: cashier/owner/admin. O Atendente (v1.0.21) fica só com Atendimento + acompanhar pedidos
  // (abertos e pedidos); Etiquetas, Delivery e WhatsApp saíram dele. production/counter/courier ficam de fora.
  etiquetas: ["cashier", "owner", "admin"],
  // Delivery (módulo): operação da equipe e entregador (este só enxerga os próprios pedidos — RLS/RPC).
  delivery: ["cashier", "owner", "admin", "courier"],
  // WhatsApp (módulo): conversas da empresa; production e courier ficam de fora (o banco confere de novo).
  whatsapp: ["cashier", "owner", "admin"],
};

export function canOpenOperationalArea(role: CompanyRole, area: OperationalArea): boolean {
  return AREA_ROLES[area].includes(role);
}

export function homePathForRole(role: CompanyRole): string {
  const area = operationalAreaOf(role);
  return area ? OPERATIONAL_PATH[area] : ADMIN_HOME_PATH;
}

export interface AuthSnapshot {
  loading: boolean; // sessão inicial ainda sendo resolvida
  hasSession: boolean;
  companiesLoading: boolean;
  role: CompanyRole | null; // papel no vínculo ATIVO da empresa ativa (null = nenhum)
  accessDisabled: boolean; // tem vínculo(s), mas nenhum ativo
  isManaged: boolean; // conta de funcionário (app_metadata.managed)
}

export type Decision =
  | { action: "wait" }
  | { action: "render" }
  | { action: "redirect"; to: string };

const WAIT: Decision = { action: "wait" };
const RENDER: Decision = { action: "render" };
const redirect = (to: string): Decision => ({ action: "redirect", to });

// Para onde uma pessoa logada, com os vínculos já carregados, deve estar.
export function landingPath(s: AuthSnapshot): string {
  if (s.role) return homePathForRole(s.role);
  // Sem vínculo ativo: vínculo desativado, ou conta de funcionário sem vínculo. Nunca
  // onboarding, para que funcionário não crie empresa.
  if (s.accessDisabled || s.isManaged) return DISABLED_ACCESS_PATH;
  return ONBOARDING_PATH;
}

// Quem chega sem sessão numa rota operacional (ou na tela de acesso desativado) volta para
// o login do funcionário; nas demais, para o login de proprietário/administrador.
function signedOutPath(route: GuardedRoute): string {
  return route === "atendimento" || route === "balcao" || route === "caixa" || route === "producao" || route === "abertos" || route === "pedidos" || route === "etiquetas" || route === "delivery" || route === "whatsapp" || route === "disabled"
    ? EMPLOYEE_LOGIN_PATH
    : ADMIN_LOGIN_PATH;
}

export function decide(route: GuardedRoute, s: AuthSnapshot): Decision {
  if (s.loading) return WAIT;

  if (!s.hasSession) {
    return route === "guest" ? RENDER : redirect(signedOutPath(route));
  }
  if (s.companiesLoading) return WAIT;

  const landing = landingPath(s);
  switch (route) {
    case "guest":
    case "root":
      return redirect(landing);
    case "onboarding":
      return landing === ONBOARDING_PATH ? RENDER : redirect(landing);
    case "disabled":
      return landing === DISABLED_ACCESS_PATH ? RENDER : redirect(landing);
    case "app":
      return s.role === "owner" || s.role === "admin" ? RENDER : redirect(landing);
    case "atendimento":
    case "balcao":
    case "caixa":
    case "producao":
    case "abertos":
    case "pedidos":
    case "etiquetas":
    case "delivery":
    case "whatsapp":
      return s.role !== null && canOpenOperationalArea(s.role, route) ? RENDER : redirect(landing);
  }
}

// --- Destino pretendido (deep link de push com a sessão fora do ar) ---------------------------------
// Quem abre uma rota protegida sem sessão vai ao login; depois de entrar, volta para ONDE QUERIA ir, desde que
// a rota seja interna, conhecida e permitida ao papel. Sem isso, cai na página inicial do papel (landingPath).

const OPERATIONAL_SEGMENT_AREA: Record<string, OperationalArea> = {
  atendimento: "atendimento",
  balcao: "balcao",
  caixa: "caixa",
  producao: "producao",
  "atendimentos-abertos": "abertos",
  pedidos: "pedidos",
  etiquetas: "etiquetas",
  delivery: "delivery",
  whatsapp: "whatsapp",
};

function pathOnly(path: string): string {
  return path.split(/[?#]/)[0];
}

// Rota que vale lembrar: interna (começa com "/", nunca "//"), sob /app ou numa área operacional conhecida.
export function rememberablePath(path: string): string | null {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//") || path.includes("\\") || path.length > 500) return null;
  const p = pathOnly(path);
  if (p === "/app" || p.startsWith("/app/")) return path;
  if (p.startsWith("/operacional/") && OPERATIONAL_SEGMENT_AREA[p.split("/")[2]]) return path;
  return null;
}

// A rota lembrada pode ser aberta por este papel? (mesmas regras dos guards)
export function pathAllowedForRole(role: CompanyRole | null, path: string): boolean {
  if (!role || rememberablePath(path) === null) return false;
  const p = pathOnly(path);
  if (p === "/app" || p.startsWith("/app/")) return role === "owner" || role === "admin";
  return canOpenOperationalArea(role, OPERATIONAL_SEGMENT_AREA[p.split("/")[2]]);
}
