export type TabType =
  | 'dashboard-live'
  | 'planos'
  | 'sizing-calculator'
  | 'wip-stocks-vendidas'
  | 'wip-demo'
  | 'cuadre-m'
  | 'cuadre-f'
  | 'master-db'
  | 'production-kpi'
  | 'slack-validation'
  | 'seguimiento-ordenes'
  | 'wip'
  | 'cuadre-fd'
  | 'cuadre-mochilas'
  | 'wip-stocks'
  | 'wip-ts'
  | 'helmets-wip'
  | 'newsoft-orders'
  | 'ups-shipping'
  | 'reemplazos'
  | 'inventario-nave-6'
  | 'inventario-desglose'
  | 'inventario-pase'
  | 'inventario-kpi'
  | 'updates-history'
  | 'manual'
  | 'configuracion';

export interface ModuleStat {
  nombre: string;
  ordenes: number;
  balance: number;
  captura: number;
  meta: number;
  reportado?: number;
}

export interface ContainerStatus {
  textoOrdenes: string;
  pctShipping: number;
  pctEnCurso: number;
  pctAcumulado: number;
}

export interface DashboardData {
  status: string;
  kpiMochilas: {
    ordenes: number;
    balance: number;
    captura: number;
    meta: number;
  };
  mochilas: ModuleStat[];
  kpiApparel: {
    ordenes: number;
    balance: number;
    captura: number;
    meta: number;
  };
  apparel: ModuleStat[];
  contenedor: ContainerStatus;
  lastUpdated?: string;
}

export type StyleCategory = 'YOUTH' | 'WOMENS' | 'ADULT';

export interface StyleBlockData {
  id: number;
  code: string;
  category: StyleCategory;
  amount: number | '';
  qtyYouth: Record<string, number>;
  qtyAdult: Record<string, number>;
  totalPcs: number;
  exactPrice: number;
  roundedPrice: number;
  roundNotes?: string;
}

export interface BlueprintItem {
  id: string;
  code: string;
  title: string;
  category: 'Mochilas BM' | 'Mochilas PS' | 'Full Dye FD' | 'Pantalones PS' | 'Forros y Accesorios';
  modelFamily: string;
  description: string;
  specs: string[];
  colorways: string[];
  imageUrl?: string;
  isCustom?: boolean;
}

export interface SubmenuItem {
  id: string;
  nombre: string;
  gid: string;
}

export interface SheetConfig {
  id: TabType;
  title: string;
  sheetId: string;
  defaultGid: string;
  subTabs: SubmenuItem[];
}

// --- CONFIGURACIÓN DE TEMAS / APARIENCIA ---
export type ThemeType = 
  | 'neon-cyber' 
  | 'dark-classic' 
  | 'tactical-blue' 
  | 'matrix-purple'
  | 'fire-gold'
  | 'crimson-red'
  | 'deep-ocean'
  | 'netsuite-erp'
  | 'sap-fiori'
  | 'salesforce-lightning'
  | 'ms-dynamics'
  | 'light-corporate';

export interface ThemeOption {
  id: ThemeType;
  name: string;
  icon: string;
  colors: {
    primary: string;
    secondary: string;
    background: string;
    cardBg: string;
    text: string;
  };
}

// --- CONFIGURACIÓN DE INVENTARIO ---
export interface InventoryKPIs {
  totalItems: number;
  validados: number;
  restantes: number;
  totalUnidades: number;
  pctAvance: number;
  pctFalta: number;
}

export interface InventoryItem {
  validado: boolean;
  codigo: string;
  item: string;
  cantidadNetSuite: number;
  balanceAlmacen: number;
  diferencia: number | string;
  ubicacion: string;
  rowNumber?: number;
  salida?: number;
  candado?: boolean;
  digitado?: boolean;
  comentario?: string;
  isLocked?: boolean;
}

// --- CONFIGURACIÓN DE KPIS Y PRESENCIA EN VIVO (CONTROL DE PRODUCCIÓN) ---
export type ProductionKpiModule =
  | 'CUADRE_M'
  | 'CUADRE_F'
  | 'MASTER_DB'
  | 'WIP'
  | 'REPORTE';

export interface ProductionActivityLog {
  id: string;
  timestamp: string;
  dateStr: string;
  hour: number;
  user: string;
  module: ProductionKpiModule;
  action: 'DIGITACION' | 'ACTUALIZACION' | 'CSV_UPLOAD' | 'ENVIO_WIP' | 'REPORTE' | 'CUADRE';
  day?: string;
  line?: string;
  rowNumber?: number;
  po?: string;
  pieces?: number;
  details?: string;
}

export interface ProductionUserPresence {
  user: string;
  module: 'CUADRE_M' | 'CUADRE_F';
  day: string;
  line: string;
  rowNumber?: number;
  field?: string;
  updatedAt: number;
}
