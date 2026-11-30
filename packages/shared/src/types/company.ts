export type CompanyRole = "owner" | "admin" | "attendant" | "cashier" | "counter" | "production" | "courier";

export interface Company {
  id: string;
  name: string;
  slug: string;
  document: string | null;
  logoUrl: string | null;
  createdAt: string;
}
