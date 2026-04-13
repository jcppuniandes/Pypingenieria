
export interface ProductivityRate {
  category: string;
  unit: string;
  rate: number; // Units per man-hour (e.g., m3/h)
  description: string;
}

export const PRODUCTIVITY_REPOSITORY: Record<string, ProductivityRate> = {
  'Structural Columns': {
    category: 'Structural Columns',
    unit: 'm3',
    rate: 0.8, // 0.8 m3 per man-hour
    description: 'Encofrado, refuerzo y vaciado de columnas de concreto'
  },
  'Structural Framing': {
    category: 'Structural Framing',
    unit: 'm3',
    rate: 0.6, // 0.6 m3 per man-hour
    description: 'Vigas y elementos estructurales horizontales'
  },
  'Walls': {
    category: 'Walls',
    unit: 'm2',
    rate: 1.5, // 1.5 m2 per man-hour
    description: 'Muros de mampostería o concreto'
  },
  'Floors': {
    category: 'Floors',
    unit: 'm2',
    rate: 2.5, // 2.5 m2 per man-hour
    description: 'Placas y acabados de piso'
  },
  'Pipes': {
    category: 'Pipes',
    unit: 'm',
    rate: 3.0, // 3.0 metros por hora-hombre
    description: 'Instalación de tubería hidrosanitaria'
  },
  'Ducts': {
    category: 'Ducts',
    unit: 'm2',
    rate: 2.0, // 2.0 m2 por hora-hombre
    description: 'Instalación de ductos de ventilación'
  },
  'Electrical Fixtures': {
    category: 'Electrical Fixtures',
    unit: 'und',
    rate: 4.0, // 4 unidades por hora-hombre
    description: 'Instalación de luminarias y tomas'
  },
  'Generic': {
    category: 'Generic',
    unit: 'und',
    rate: 1.0,
    description: 'Rendimiento genérico para elementos no clasificados'
  }
};

export const calculateEffort = (category: string, quantity: number): number => {
  const rateInfo = PRODUCTIVITY_REPOSITORY[category] || PRODUCTIVITY_REPOSITORY['Generic'];
  // Effort (Man-Hours) = Quantity / Rate
  // Example: 10 m3 / 0.8 m3/h = 12.5 man-hours
  return Number((quantity / rateInfo.rate).toFixed(2));
};
