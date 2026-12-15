// Bibliothèques chargées par des balises <script> et petites extensions du navigateur.
declare const supabase: typeof import('@supabase/supabase-js');

declare module 'https://*';

interface Window {
  [key: string]: any;
}

interface Navigator {
  standalone?: boolean;
}

// Petites mémoires accrochées aux éléments, pour ne pas reconstruire l'écran sans raison
interface HTMLElement {
  _h?: string;
  _k?: string;
  from?: number;
  _lg?: number;
  t?: any;
}

declare const fx3d: { celebrate(won: boolean): void; burst(): void };
