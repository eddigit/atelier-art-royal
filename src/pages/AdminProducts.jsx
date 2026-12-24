import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  Upload, 
  Trash2, 
  Package, 
  AlertCircle, 
  CheckCircle2,
  Loader2,
  Eye,
  Edit,
  Download,
  Grid,
  List,
  Search,
  CheckSquare,
  Square,
  Power,
  PowerOff,
  Award
} from 'lucide-react';
import { parseCsv, decodeCsv, mapRows } from '@/lib/csv';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { toast } from 'sonner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import CsvFieldMapper from '@/components/admin/CsvFieldMapper';
import ProductStatsCards from '@/components/admin/ProductStatsCards';
import ProductEditDialogFull from '@/components/admin/ProductEditDialogFull';
import ProductListView from '@/components/admin/ProductListView';
import ProductGridView from '@/components/admin/ProductGridView';

const IMPORT_BATCH = 40;

export default function AdminProducts() {
  const queryClient = useQueryClient();
  const [isImporting, setIsImporting] = useState(false);
  const [importResults, setImportResults] = useState(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [csvHeaders, setCsvHeaders] = useState(null);
  const [fieldMapping, setFieldMapping] = useState({});
  const [csvRows, setCsvRows] = useState([]);
  const [importProgress, setImportProgress] = useState(0);
  const [viewMode, setViewMode] = useState('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingProduct, setEditingProduct] = useState(null);
  const [activeTab, setActiveTab] = useState('products');
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [filterRite, setFilterRite] = useState('all');
  const [filterObedience, setFilterObedience] = useState('all');
  const [filterDegreeOrder, setFilterDegreeOrder] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');


  const { data: user } = useQuery({
    queryKey: ['user'],
    queryFn: () => base44.auth.me()
  });

  const { data: products = [], isLoading } = useQuery({
    queryKey: ['admin-products'],
    queryFn: () => base44.entities.Product.list('-created_date', 500),
    initialData: []
  });

  const { data: rites = [] } = useQuery({
    queryKey: ['rites'],
    queryFn: () => base44.entities.Rite.list('order', 100),
    initialData: []
  });

  const { data: obediences = [] } = useQuery({
    queryKey: ['obediences'],
    queryFn: () => base44.entities.Obedience.list('order', 100),
    initialData: []
  });

  const { data: degreeOrders = [] } = useQuery({
    queryKey: ['degreeOrders'],
    queryFn: () => base44.entities.DegreeOrder.list('level', 200),
    initialData: []
  });

  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: () => base44.entities.Category.list('order', 100),
    initialData: []
  });

  const deleteAllMutation = useMutation({
    mutationFn: async () => {
      const allProducts = await base44.entities.Product.list('-created_date', 1000);
      await Promise.all(allProducts.map(p => base44.entities.Product.delete(p.id)));
      return allProducts.length;
    },
    onSuccess: (count) => {
      queryClient.invalidateQueries(['admin-products']);
      toast.success(`${count} produits supprimés`);
      setShowDeleteDialog(false);
    }
  });

  const deleteProductMutation = useMutation({
    mutationFn: (id) => base44.entities.Product.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries(['admin-products']);
      toast.success('Produit supprimé');
    }
  });

  const bulkUpdateMutation = useMutation({
    mutationFn: async ({ productIds, updates }) => {
      await Promise.all(productIds.map(id => {
        const product = products.find(p => p.id === id);
        // Rites, obediences and degrees are lists: add to the product's own, never replace them
        const changes = Object.fromEntries(Object.entries(updates).map(([field, value]) => (
          field.endsWith('_ids') ? [field, [...new Set([...(product?.[field] || []), value])]] : [field, value]
        )));
        return base44.entities.Product.update(id, changes);
      }));
    },
    onError: (error) => {
      queryClient.invalidateQueries(['admin-products']);
      toast.error('Mise à jour incomplète : ' + error.message);
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['admin-products']);
      setSelectedProducts([]);
      toast.success('Produits mis à jour');
    }
  });

  const filteredProducts = products.filter(p => {
    if (searchQuery && !(p.name?.toLowerCase().includes(searchQuery.toLowerCase()) || p.sku?.toLowerCase().includes(searchQuery.toLowerCase()))) {
      return false;
    }
    
    // Support both single and multiple format
    if (filterRite !== 'all') {
      const riteIds = Array.isArray(p.rite_ids) && p.rite_ids.length > 0 
        ? p.rite_ids 
        : (p.rite_id ? [p.rite_id] : []);
      if (!riteIds.includes(filterRite)) return false;
    }
    
    if (filterObedience !== 'all') {
      const obedienceIds = Array.isArray(p.obedience_ids) && p.obedience_ids.length > 0 
        ? p.obedience_ids 
        : (p.obedience_id ? [p.obedience_id] : []);
      if (!obedienceIds.includes(filterObedience)) return false;
    }
    
    if (filterDegreeOrder !== 'all') {
      const degreeIds = Array.isArray(p.degree_order_ids) && p.degree_order_ids.length > 0 
        ? p.degree_order_ids 
        : (p.degree_order_id ? [p.degree_order_id] : []);
      if (!degreeIds.includes(filterDegreeOrder)) return false;
    }
    
    if (filterCategory !== 'all') {
      const categoryIds = Array.isArray(p.category_ids) && p.category_ids.length > 0 
        ? p.category_ids 
        : (p.category_id ? [p.category_id] : []);
      if (!categoryIds.includes(filterCategory)) return false;
    }
    
    if (filterStatus === 'active' && !p.is_active) return false;
    if (filterStatus === 'inactive' && p.is_active !== false) return false;
    return true;
  });

  const allSelected = filteredProducts.length > 0 && selectedProducts.length === filteredProducts.length;
  const someSelected = selectedProducts.length > 0 && selectedProducts.length < filteredProducts.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedProducts([]);
    } else {
      setSelectedProducts(filteredProducts.map(p => p.id));
    }
  };

  const toggleSelectProduct = (id) => {
    setSelectedProducts(prev => 
      prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
    );
  };

  const handleBulkAction = (action, value) => {
    if (selectedProducts.length === 0) return;

    const updates = {};
    if (action === 'activate') updates.is_active = true;
    else if (action === 'deactivate') updates.is_active = false;
    else if (action === 'rite') updates.rite_ids = value;
    else if (action === 'obedience') updates.obedience_ids = value;
    else if (action === 'degreeOrder') updates.degree_order_ids = value;

    bulkUpdateMutation.mutate({ productIds: selectedProducts, updates });
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setCsvHeaders(null);
    setCsvRows([]);
    setImportResults(null);
    setFieldMapping({});

    try {
      const { headers, rows } = parseCsv(decodeCsv(await file.arrayBuffer()));
      setCsvHeaders(headers);
      setCsvRows(rows);
      toast.success(`${rows.length} ligne(s) lue(s) : vérifiez les colonnes ci-dessous`);
    } catch (error) {
      toast.error('Fichier non lisible : ' + error.message);
    }
  };

  const handleMappingChange = (mapping) => {
    setFieldMapping(mapping);
    setImportResults(null); // a check is only valid for the mapping it was run with
  };

  // dryRun = check only, nothing is written
  const runImport = async (dryRun) => {
    setIsImporting(true);
    setImportResults(null);
    setImportProgress(0);

    const { rows, errors } = mapRows(csvRows, csvHeaders, fieldMapping);
    const total = { dry_run: dryRun, imported: 0, updated: 0, skipped: 0, errors: [...errors], warnings: [] };
    try {
      for (let i = 0; i < rows.length; i += IMPORT_BATCH) {
        const { data } = await base44.functions.invoke('importProducts', {
          rows: rows.slice(i, i + IMPORT_BATCH),
          dry_run: dryRun
        });
        for (const k of ['imported', 'updated', 'skipped']) total[k] += data[k];
        total.errors.push(...data.errors);
        total.warnings.push(...data.warnings);
        setImportProgress(Math.min(rows.length, i + IMPORT_BATCH));
      }
      if (!dryRun) toast.success(`Import terminé : ${total.imported} créé(s), ${total.updated} mis à jour`);
    } catch (error) {
      total.errors.push(`Arrêt avant la fin : ${error.message}`);
      toast.error('Import interrompu : ' + error.message);
    } finally {
      setImportResults(total);
      setIsImporting(false);
      if (!dryRun) queryClient.invalidateQueries(['admin-products']);
    }
  };

  if (!user || user.role !== 'admin') {
    return (
      <div className="container mx-auto px-4 py-20 text-center">
        <AlertCircle className="w-16 h-16 text-destructive mx-auto mb-4" />
        <h2 className="text-2xl font-bold mb-4">Accès refusé</h2>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-12">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-4xl font-bold mb-2">Gestion des Produits</h1>
          <p className="text-muted-foreground">
            {products.length} produit{products.length > 1 ? 's' : ''} dans le catalogue
          </p>
        </div>
        <Button
          size="lg"
          onClick={() => setEditingProduct({ sizes: [], colors: [], materials: [] })}
          className="bg-primary hover:bg-primary/90"
        >
          <Package className="w-5 h-5 mr-2" />
          Créer un produit
        </Button>
      </div>

      <ProductStatsCards products={products} />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="mb-6">
          <TabsTrigger value="products">
            <Package className="w-4 h-4 mr-2" />
            Produits
          </TabsTrigger>
          <TabsTrigger value="import">
            <Upload className="w-4 h-4 mr-2" />
            Importer CSV
          </TabsTrigger>
        </TabsList>

        <TabsContent value="products">
      {/* Filters */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-base">Filtres avancés</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <Select value={filterRite} onValueChange={setFilterRite}>
              <SelectTrigger>
                <SelectValue placeholder="Rite" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les rites</SelectItem>
                {rites.map(r => (
                  <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterObedience} onValueChange={setFilterObedience}>
              <SelectTrigger>
                <SelectValue placeholder="Obédience" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes les obédiences</SelectItem>
                {obediences.map(o => (
                  <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterDegreeOrder} onValueChange={setFilterDegreeOrder}>
              <SelectTrigger>
                <SelectValue placeholder="Degré" />
              </SelectTrigger>
              <SelectContent className="max-h-80">
                <SelectItem value="all">Tous les degrés</SelectItem>
                {degreeOrders.map(d => (
                  <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterCategory} onValueChange={setFilterCategory}>
              <SelectTrigger>
                <SelectValue placeholder="Catégorie" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes les catégories</SelectItem>
                {categories.map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger>
                <SelectValue placeholder="Statut" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les statuts</SelectItem>
                <SelectItem value="active">Actifs</SelectItem>
                <SelectItem value="inactive">Inactifs</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Bulk Actions */}
      {selectedProducts.length > 0 && (
        <Card className="mb-6 border-primary/50">
          <CardContent className="pt-6">
            <div className="flex flex-wrap items-center gap-3">
              <Badge variant="outline" className="text-sm">
                {selectedProducts.length} produit{selectedProducts.length > 1 ? 's' : ''} sélectionné{selectedProducts.length > 1 ? 's' : ''}
              </Badge>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleBulkAction('activate')}
                disabled={bulkUpdateMutation.isPending}
              >
                <Power className="w-4 h-4 mr-2" />
                Activer
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleBulkAction('deactivate')}
                disabled={bulkUpdateMutation.isPending}
              >
                <PowerOff className="w-4 h-4 mr-2" />
                Désactiver
              </Button>
              <Select onValueChange={(v) => handleBulkAction('rite', v)} disabled={bulkUpdateMutation.isPending}>
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="Assigner un rite" />
                </SelectTrigger>
                <SelectContent>
                  {rites.map(r => (
                    <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select onValueChange={(v) => handleBulkAction('obedience', v)} disabled={bulkUpdateMutation.isPending}>
                <SelectTrigger className="w-52">
                  <SelectValue placeholder="Assigner une obédience" />
                </SelectTrigger>
                <SelectContent>
                  {obediences.map(o => (
                    <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select onValueChange={(v) => handleBulkAction('degreeOrder', v)} disabled={bulkUpdateMutation.isPending}>
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="Assigner un degré" />
                </SelectTrigger>
                <SelectContent className="max-h-80">
                  {degreeOrders.map(d => (
                    <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Products List */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1">
              <Checkbox
                checked={allSelected}
                onCheckedChange={toggleSelectAll}
                className={someSelected ? 'data-[state=checked]:bg-primary/50' : ''}
              />
              <div className="flex-1 max-w-md">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Rechercher par nom ou SKU..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant={viewMode === 'list' ? 'default' : 'outline'}
                size="icon"
                onClick={() => setViewMode('list')}
              >
                <List className="w-4 h-4" />
              </Button>
              <Button
                variant={viewMode === 'grid' ? 'default' : 'outline'}
                size="icon"
                onClick={() => setViewMode('grid')}
              >
                <Grid className="w-4 h-4" />
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setShowDeleteDialog(true)}
                disabled={products.length === 0}
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Tout supprimer
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-center text-muted-foreground py-8">Chargement...</p>
          ) : filteredProducts.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">
              {searchQuery ? 'Aucun produit trouvé' : 'Aucun produit. Importez un fichier CSV pour commencer.'}
            </p>
          ) : viewMode === 'list' ? (
            <ProductListView 
              products={filteredProducts}
              onEdit={setEditingProduct}
              onDelete={(id) => deleteProductMutation.mutate(id)}
              selectedProducts={selectedProducts}
              onToggleSelect={toggleSelectProduct}
            />
          ) : (
            <ProductGridView 
              products={filteredProducts}
              onEdit={setEditingProduct}
              onDelete={(id) => deleteProductMutation.mutate(id)}
              selectedProducts={selectedProducts}
              onToggleSelect={toggleSelectProduct}
            />
          )}
        </CardContent>
      </Card>
        </TabsContent>

        <TabsContent value="import">

      {/* Import Section */}
      <div className="space-y-6 mb-8">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="w-5 h-5" />
              Étape 1 : Charger le fichier CSV
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <Input
                type="file"
                accept=".csv"
                onChange={handleFileUpload}
                disabled={isImporting}
                className="max-w-md"
              />
            </div>
            <div className="text-sm text-muted-foreground">
              <p className="font-medium mb-2">Format attendu :</p>
              <ul className="list-disc list-inside space-y-1 ml-2">
                <li>Fichier CSV venant d'Excel ou de WooCommerce, avec les titres de colonnes en première ligne</li>
                <li>Une référence déjà présente sur le site est mise à jour, une nouvelle est créée</li>
                <li>Une case vide ne supprime rien sur le site</li>
                <li>Photos : adresses web séparées par des virgules, elles remplacent celles du produit</li>
              </ul>
            </div>
          </CardContent>
        </Card>

        {csvHeaders && (
          <>
            <CsvFieldMapper 
              csvHeaders={csvHeaders}
              mapping={fieldMapping}
              onMappingChange={handleMappingChange}
            />

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5" />
                  Étape 3 : Vérifier puis importer
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-3">
                  <Button
                    onClick={() => runImport(true)}
                    disabled={isImporting}
                    size="lg"
                    variant="outline"
                    className="flex-1"
                  >
                    <Search className="w-4 h-4 mr-2" />
                    Vérifier le fichier
                  </Button>
                  <Button
                    onClick={() => runImport(false)}
                    disabled={isImporting || !importResults?.dry_run || importResults.imported + importResults.updated === 0}
                    size="lg"
                    className="flex-1"
                  >
                    <Upload className="w-4 h-4 mr-2" />
                    Importer les produits
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground text-center">
                  {isImporting
                    ? `Traitement en cours : ${importProgress} / ${csvRows.length} lignes. Ne fermez pas la page.`
                    : "La vérification ne modifie rien : elle montre ce qui sera créé ou mis à jour."}
                </p>
              </CardContent>
            </Card>
          </>
        )}

        {importResults && (
          <Card>
            <CardContent className="pt-6 space-y-3 text-sm">
              <h4 className="font-semibold text-base flex items-center gap-2">
                {importResults.errors.length === 0
                  ? <CheckCircle2 className="w-5 h-5 text-green-500" />
                  : <AlertCircle className="w-5 h-5 text-red-500" />}
                {importResults.dry_run ? 'Vérification : rien n\'a encore été modifié' : 'Import terminé'}
              </h4>
              <p>{importResults.imported} produit(s) {importResults.dry_run ? 'à créer' : 'créé(s)'}</p>
              <p>{importResults.updated} produit(s) {importResults.dry_run ? 'à mettre à jour' : 'mis à jour'}</p>
              {importResults.skipped > 0 && <p>{importResults.skipped} variation(s) WooCommerce ignorée(s)</p>}
              {[['errors', 'ligne(s) refusée(s)'], ['warnings', 'remarque(s)']].map(([key, label]) => (
                importResults[key].length > 0 && (
                  <details key={key} open={key === 'errors'}>
                    <summary className="cursor-pointer font-medium">{importResults[key].length} {label}</summary>
                    <ul className="mt-2 max-h-64 overflow-y-auto border rounded p-3 space-y-1 text-xs">
                      {importResults[key].map((message, i) => <li key={i}>{message}</li>)}
                    </ul>
                  </details>
                )
              ))}
            </CardContent>
          </Card>
        )}
      </div>

        </TabsContent>
      </Tabs>

      {/* Edit Dialog */}
      {editingProduct && (
        <ProductEditDialogFull
          product={editingProduct}
          open={!!editingProduct}
          onClose={() => setEditingProduct(null)}
          onSaved={() => queryClient.invalidateQueries(['admin-products'])}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Êtes-vous sûr ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action supprimera définitivement <strong>tous les {products.length} produits</strong> de la base de données.
              Cette action est irréversible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteAllMutation.mutate()}
              className="bg-destructive hover:bg-destructive/90"
            >
              {deleteAllMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Suppression...
                </>
              ) : (
                'Supprimer tout'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}