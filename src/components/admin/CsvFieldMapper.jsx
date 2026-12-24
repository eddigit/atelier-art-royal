import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { ArrowRight } from 'lucide-react';

const ENTITY_FIELDS = [
  { value: 'product_id', label: 'ID Produit (pour mise à jour)', required: false },
  { value: 'name', label: 'Nom du produit', required: true },
  { value: 'price', label: 'Tarif régulier €', required: true },
  { value: 'compare_at_price', label: 'Tarif promo €', required: false },
  { value: 'sku', label: 'Référence produit', required: false },
  { value: 'woo_type', label: 'Type WooCommerce (variations ignorées)', required: false },
  { value: 'product_type', label: 'Type produit', required: false },
  { value: 'rite_hint', label: 'Rite / obédience (détection)', required: false },
  { value: 'grade_hint', label: 'Ordre et degré (détection)', required: false },
  { value: 'category_id', label: 'Famille produit', required: false },
  { value: 'description', label: 'Description', required: false },
  { value: 'short_description', label: 'Description courte', required: false },
  { value: 'images', label: 'Photos (adresses web)', required: false },
  { value: 'sizes', label: 'Taille', required: false },
  { value: 'tags', label: 'Étiquettes Tag', required: false },
  { value: 'is_active', label: 'Publié ? (1=Oui)', required: false },
  { value: 'featured', label: 'Mis en avant ? (1=Oui)', required: false },
  { value: 'promo_start_date', label: 'Date début promo', required: false },
  { value: 'promo_end_date', label: 'Date fin promo', required: false },
  { value: 'stock_status', label: 'En stock ? (instock/outofstock)', required: false },
  { value: 'stock_quantity', label: 'Nombre de produits en stock', required: false },
  { value: 'low_stock_threshold', label: 'Montant stock faible', required: false },
  { value: 'allow_backorders', label: 'Autoriser rupture ? (1=Oui)', required: false },
  { value: 'sold_individually', label: 'Vendre individuellement ? (1=Oui)', required: false },
  { value: 'weight', label: 'Poids (kg)', required: false },
  { value: 'length', label: 'Longueur (cm)', required: false },
  { value: 'width', label: 'Largeur (cm)', required: false },
  { value: 'height', label: 'Hauteur (cm)', required: false },
  { value: 'tax_status', label: 'État de la TVA', required: false },
  { value: 'tax_class', label: 'Classe de TVA (A/B/C)', required: false },
  { value: 'shipping_class', label: 'Classe d\'expédition (A/B/C)', required: false },
  { value: 'enable_reviews', label: 'Autoriser avis clients ? (1=Oui)', required: false },
  { value: 'customer_note', label: 'Note de commande', required: false },
  { value: 'product_groups', label: 'Groupes de produits', required: false },
  { value: 'ignore', label: '— Ignorer —', required: false }
];

// Column titles recognised automatically (old shop export, WooCommerce export, simple Excel files)
const KNOWN_HEADERS = {
  product_id: ['ID'],
  woo_type: ['Type'],
  product_type: ['Type produit'],
  grade_hint: ['Ordre et degré', 'Degré', 'Degrés'],
  rite_hint: ['Obédiences', 'Obédience', 'Rite', 'Rites'],
  name: ['Nom du produit', 'Nom', 'Name'],
  sku: ['Référence du produit', 'Référence produit', 'Référence', 'UGS', 'SKU'],
  images: ['Images du produit ( à importer )', 'Images', 'Image', 'Photos'],
  sizes: ['Taille', 'Tailles'],
  price: ['Tarif régulier €', 'Tarif régulier', 'Prix', 'Prix €', 'Tarif', 'Regular price'],
  compare_at_price: ['Tarif promo', 'Tarif promo €', 'Prix promo', 'Sale price'],
  short_description: ['Description courte'],
  description: ['Description'],
  is_active: ['Publié', 'Publié ?'],
  featured: ['Mis en avant ?'],
  promo_start_date: ['Date de début de promo'],
  promo_end_date: ['Date de fin de promo'],
  stock_status: ['En stock ?'],
  stock_quantity: ['Stock', 'Quantité'],
  low_stock_threshold: ['Montant de stock faible'],
  tax_status: ['État de la TVA'],
  tax_class: ['Classe de TVA'],
  shipping_class: ["Classe d'expédition"],
  allow_backorders: ['Autoriser les commandes de produits en rupture ?'],
  sold_individually: ['Vendre individuellement ?'],
  weight: ['Poids (kg)', 'Poids'],
  length: ['Longueur (cm)', 'Longueur'],
  width: ['Largeur (cm)', 'Largeur'],
  height: ['Hauteur (cm)', 'Hauteur'],
  enable_reviews: ['Autoriser les avis clients ?'],
  customer_note: ['Note de commande'],
  tags: ['Étiquettes Tag', 'Étiquettes'],
  category_id: ['Famille produit', 'Famille', 'Catégorie', 'Catégories'],
  product_groups: ['Groupes de produits'],
};

const normalize = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9]+/g, ' ').trim().toLowerCase();

const FIELD_BY_HEADER = new Map(
  Object.entries(KNOWN_HEADERS).flatMap(([field, titles]) => titles.map((t) => [normalize(t), field]))
);

export default function CsvFieldMapper({ csvHeaders, mapping, onMappingChange }) {
  const [localMapping, setLocalMapping] = useState({});

  useEffect(() => {
    if (csvHeaders && csvHeaders.length > 0 && Object.keys(localMapping).length === 0) {
      // Auto-map based on defaults
      const autoMapping = {};
      csvHeaders.forEach(header => {
        const cleanHeader = header.trim();
        autoMapping[cleanHeader] = FIELD_BY_HEADER.get(normalize(cleanHeader)) || 'ignore';
      });
      setLocalMapping(autoMapping);
      onMappingChange(autoMapping);
    }
  }, [csvHeaders]);

  const handleFieldChange = (csvField, entityField) => {
    const newMapping = { ...localMapping, [csvField]: entityField };
    setLocalMapping(newMapping);
    onMappingChange(newMapping);
  };

  if (!csvHeaders || csvHeaders.length === 0) {
    return null;
  }

  const mappedFields = Object.values(localMapping).filter(v => v !== 'ignore');
  const requiredFields = ENTITY_FIELDS.filter(f => f.required);
  const allRequiredMapped = requiredFields.every(rf => 
    mappedFields.includes(rf.value)
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Mappage des colonnes CSV</CardTitle>
          <div className="flex items-center gap-2">
            {allRequiredMapped ? (
              <Badge className="bg-green-600/20 text-green-400 border-green-600/30">✓ Champs requis OK</Badge>
            ) : (
              <Badge className="bg-red-600/20 text-red-400 border-red-600/30">⚠ Champs requis manquants</Badge>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {csvHeaders.map((csvField, i) => (
            <div key={`${csvField}-${i}`} className="flex items-center gap-4 p-3 border rounded-lg bg-muted/30">
              <div className="flex-1">
                <p className="font-medium text-sm">{csvField}</p>
                <p className="text-xs text-muted-foreground">Colonne CSV</p>
              </div>
              <ArrowRight className="w-4 h-4 text-muted-foreground" />
              <div className="flex-1">
                <Select
                  value={localMapping[csvField] || 'ignore'}
                  onValueChange={(value) => handleFieldChange(csvField, value)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Sélectionner..." />
                  </SelectTrigger>
                  <SelectContent>
                    {ENTITY_FIELDS.map((field) => (
                      <SelectItem key={field.value} value={field.value}>
                        {field.label}
                        {field.required && <span className="text-red-500 ml-1">*</span>}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 p-4 bg-blue-600/10 border border-blue-600/30 rounded-lg">
          <h4 className="font-semibold text-sm mb-2">📋 Résumé du mappage</h4>
          <div className="text-xs space-y-1">
            <p>• Colonnes CSV détectées : <strong>{csvHeaders.length}</strong></p>
            <p>• Colonnes mappées : <strong>{mappedFields.length}</strong></p>
            <p>• Colonnes ignorées : <strong>{csvHeaders.length - mappedFields.length}</strong></p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}