export interface WoodPalette {
  isLightOak: boolean;
  woodDark: string; // App bar, nav
  woodMedium: string; // Main background
  woodShelf: string; // Shelf base
  woodShelfHighlight: string;
  woodShelfShadow: string;
  woodBorder: string; // Border filigree
  goldPrimary: string; // Primary gold/brass
  textOnGold: string;
  textOnWoodBorder: string;
  paperSurface: string; // Aged paper
  paperSurfaceElevated: string;
  paperBorder: string;
  textOnWood: string;
  textSecondaryOnWood: string;
  textOnPaper: string;
  textSecondaryOnPaper: string;
  starGold: string;
  starWood: string;
  errorRustic: string;
  successTextOnPaper: string;
  infoTextOnPaper: string;
  warningTextOnPaper: string;
}

export const DarkWalnutPalette: WoodPalette = {
  isLightOak: false,
  woodDark: '#201007',
  woodMedium: '#3D2214',
  woodShelf: '#6E3F21',
  woodShelfHighlight: '#94582E',
  woodShelfShadow: '#150A04',
  woodBorder: '#BD9269',
  goldPrimary: '#E8C98A',
  textOnGold: '#221006',
  textOnWoodBorder: '#221006',
  paperSurface: '#2B1D16',
  paperSurfaceElevated: '#39271D',
  paperBorder: '#826347',
  textOnWood: '#FDF8F0',
  textSecondaryOnWood: '#DFCAAE',
  textOnPaper: '#F4E7D2',
  textSecondaryOnPaper: '#D3BA9D',
  starGold: '#E8C98A',
  starWood: '#8A4B12',
  errorRustic: '#FF9B86',
  successTextOnPaper: '#8AE0B6',
  infoTextOnPaper: '#A5CBFF',
  warningTextOnPaper: '#E8C98A',
};

export const LightOakPalette: WoodPalette = {
  isLightOak: true,
  woodDark: '#362012', // Rich dark chestnut oak for header and nav to ensure >8:1 contrast
  woodMedium: '#D8C2A7',
  woodShelf: '#B5895D',
  woodShelfHighlight: '#D4A77B',
  woodShelfShadow: '#5A3D24',
  woodBorder: '#8A5D3B',
  goldPrimary: '#E8C98A', // High contrast brass gold
  textOnGold: '#26160B',
  textOnWoodBorder: '#FFFFFF',
  paperSurface: '#FAF4EB',
  paperSurfaceElevated: '#FFFFFF',
  paperBorder: '#D9C8B2',
  textOnWood: '#FDF8F0', // High contrast cream on woodDark (>12:1)
  textSecondaryOnWood: '#DFCAAE', // (>7.5:1 on woodDark)
  textOnPaper: '#22150C', // Deep ink on paper (>14:1)
  textSecondaryOnPaper: '#543825', // Warm wood secondary (>7.5:1 on paper)
  starGold: '#D4881E',
  starWood: '#8A4B12',
  errorRustic: '#B82E20',
  successTextOnPaper: '#065F46',
  infoTextOnPaper: '#1E40AF',
  warningTextOnPaper: '#92400E',
};

export function getPalette(isLightOak: boolean): WoodPalette {
  return isLightOak ? LightOakPalette : DarkWalnutPalette;
}

