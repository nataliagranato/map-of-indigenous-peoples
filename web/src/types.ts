export type Geometry =
  | { type: "Polygon"; coordinates: number[][][] }
  | { type: "MultiPolygon"; coordinates: number[][][][] };

export type TerritorioProperties = {
  id: number;
  nome: string;
  povos: string[];
  uf: string;
  municipio: string;
  areaHa: number;
  fase: string;
  modalidade: string;
  cr: string;
  populacao: number | null;
  populacaoIndigena: number | null;
  percentualIndigena: number | null;
  bioma: string | null;
};

export type Territorio = {
  type: "Feature";
  geometry: Geometry;
  properties: TerritorioProperties;
};

export type TerritoriosResponse = {
  updatedAt: string;
  source: "memory" | "disk" | "seed" | "live";
  features: Territorio[];
};
