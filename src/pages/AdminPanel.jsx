import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AlertCircle, LayoutDashboard, Package, Users, Factory, ShoppingCart, Award, Warehouse, Star, Sparkles, Building2, GraduationCap, Home, TrendingUp, ClipboardList, Grid, Briefcase, MessageCircle, Download, Key, BookOpen, UserCog, LifeBuoy } from 'lucide-react';
import AdminDashboard from './AdminDashboard';
import AdminProducts from './AdminProducts';
import AdminCustomers from './AdminCustomers';
import AdminProduction from './AdminProduction';
import AdminOrders from './AdminOrders';
import AdminRites from './AdminRites';
import AdminObediences from './AdminObediences';
import AdminDegreeOrders from './AdminDegreeOrders';
import AdminStock from './AdminStock';
import AdminReviews from './AdminReviews';
import AdminHome from './AdminHome';
import AdminAI from './AdminAI';
import AdminLeads from './AdminLeads';
import AdminAnalytics from './AdminAnalytics';
import AdminInventory from './AdminInventory';
import AdminCategories from './AdminCategories';
import AdminChat from './AdminChat';
import AdminBusinessPipeline from './AdminBusinessPipeline';
import AdminExport from './AdminExport';
import AdminSecrets from './AdminSecrets';
import AdminDocumentation from './AdminDocumentation';
import AdminProductRelations from './AdminProductRelations';
import AdminUsers from './AdminUsers';
import AdminSupport from './AdminSupport';

export default function AdminPanel() {
  const urlParams = new URLSearchParams(window.location.search);
  const initialTab = urlParams.get('tab') || 'dashboard';
  const [activeTab, setActiveTab] = useState(initialTab);

  const { data: user, isLoading: isLoadingUser } = useQuery({
    queryKey: ['user'],
    queryFn: () => base44.auth.me(),
    retry: false
  });

  useEffect(() => {
    const handlePopstate = () => {
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = urlParams.get('tab') || 'dashboard';
      setActiveTab(tabParam);
    };

    window.addEventListener('popstate', handlePopstate);
    return () => window.removeEventListener('popstate', handlePopstate);
  }, []);

  useEffect(() => {
    const newUrl = new URL(window.location);
    newUrl.searchParams.set('tab', activeTab);
    window.history.replaceState({}, '', newUrl);
  }, [activeTab]);

  if (isLoadingUser) {
    return (
      <div className="container mx-auto px-4 py-20 text-center">
        <p className="text-muted-foreground">Chargement...</p>
      </div>
    );
  }

  if (!user || user.role !== 'admin') {
    return (
      <div className="container mx-auto px-4 py-20 text-center">
        <AlertCircle className="w-16 h-16 text-destructive mx-auto mb-4" />
        <h2 className="text-2xl font-bold mb-4">Accès refusé</h2>
        <p className="text-muted-foreground">Vous devez être administrateur pour accéder à cette page.</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 bg-slate-50">
      <div className="mb-6">
        <h1 className="text-4xl font-bold mb-2">Administration</h1>
        <p className="text-muted-foreground">Gestion complète de la plateforme</p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9 h-auto p-0 gap-0 bg-transparent">
          <TabsTrigger value="dashboard" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-xs font-medium">Dashboard</span>
          </TabsTrigger>
          <TabsTrigger value="products" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Package className="w-5 h-5" />
            <span className="text-xs font-medium">Produits</span>
          </TabsTrigger>
          <TabsTrigger value="customers" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Users className="w-5 h-5" />
            <span className="text-xs font-medium">Clients</span>
          </TabsTrigger>
          <TabsTrigger value="users" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <UserCog className="w-5 h-5" />
            <span className="text-xs font-medium">Utilisateurs</span>
          </TabsTrigger>
          <TabsTrigger value="leads" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Users className="w-5 h-5" />
            <span className="text-xs font-medium">Leads</span>
          </TabsTrigger>
          <TabsTrigger value="production" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Factory className="w-5 h-5" />
            <span className="text-xs font-medium">Production</span>
          </TabsTrigger>
          <TabsTrigger value="orders" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <ShoppingCart className="w-5 h-5" />
            <span className="text-xs font-medium">Commandes</span>
          </TabsTrigger>
          <TabsTrigger value="rites" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Award className="w-5 h-5" />
            <span className="text-xs font-medium">Rites</span>
          </TabsTrigger>
          <TabsTrigger value="obediences" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Building2 className="w-5 h-5" />
            <span className="text-xs font-medium">Obédiences</span>
          </TabsTrigger>
          <TabsTrigger value="degrees" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <GraduationCap className="w-5 h-5" />
            <span className="text-xs font-medium">Degrés</span>
          </TabsTrigger>
          <TabsTrigger value="categories" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Grid className="w-5 h-5" />
            <span className="text-xs font-medium">Catégories</span>
          </TabsTrigger>
          <TabsTrigger value="stock" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Warehouse className="w-5 h-5" />
            <span className="text-xs font-medium">Stocks</span>
          </TabsTrigger>
          <TabsTrigger value="support" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <LifeBuoy className="w-5 h-5" />
            <span className="text-xs font-medium">Support</span>
          </TabsTrigger>
          <TabsTrigger value="inventory" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <ClipboardList className="w-5 h-5" />
            <span className="text-xs font-medium">Inventaire</span>
          </TabsTrigger>
          <TabsTrigger value="reviews" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Star className="w-5 h-5" />
            <span className="text-xs font-medium">Avis</span>
          </TabsTrigger>
          <TabsTrigger value="home" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Home className="w-5 h-5" />
            <span className="text-xs font-medium">Accueil</span>
          </TabsTrigger>
          <TabsTrigger value="ai" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Sparkles className="w-5 h-5" />
            <span className="text-xs font-medium">IA</span>
          </TabsTrigger>
          <TabsTrigger value="analytics" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <TrendingUp className="w-5 h-5" />
            <span className="text-xs font-medium">Stats</span>
          </TabsTrigger>
          <TabsTrigger value="chat" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <MessageCircle className="w-5 h-5" />
            <span className="text-xs font-medium">Chat</span>
          </TabsTrigger>
          <TabsTrigger value="pipeline" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Briefcase className="w-5 h-5" />
            <span className="text-xs font-medium">Affaires</span>
          </TabsTrigger>
          <TabsTrigger value="export" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Download className="w-5 h-5" />
            <span className="text-xs font-medium">Export</span>
          </TabsTrigger>
          <TabsTrigger value="secrets" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Key className="w-5 h-5" />
            <span className="text-xs font-medium">Secrets</span>
          </TabsTrigger>
          <TabsTrigger value="documentation" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <BookOpen className="w-5 h-5" />
            <span className="text-xs font-medium">Docs</span>
          </TabsTrigger>
          <TabsTrigger value="relations" className="flex flex-col items-center justify-center gap-2 py-4 px-3 rounded-none border border-border data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Package className="w-5 h-5" />
            <span className="text-xs font-medium">Relations</span>
          </TabsTrigger>
          </TabsList>

        <TabsContent value="dashboard" className="space-y-4">
          <AdminDashboard onNavigateToTab={setActiveTab} />
        </TabsContent>

        <TabsContent value="products" className="space-y-4">
          <AdminProducts />
        </TabsContent>

        <TabsContent value="customers" className="space-y-4">
          <AdminCustomers />
        </TabsContent>

        <TabsContent value="users" className="space-y-4">
          <AdminUsers />
        </TabsContent>

        <TabsContent value="leads" className="space-y-4">
          <AdminLeads />
        </TabsContent>

        <TabsContent value="production" className="space-y-4">
          <AdminProduction />
        </TabsContent>

        <TabsContent value="orders" className="space-y-4">
          <AdminOrders />
        </TabsContent>

        <TabsContent value="rites" className="space-y-4">
          <AdminRites />
        </TabsContent>

        <TabsContent value="obediences" className="space-y-4">
          <AdminObediences />
        </TabsContent>

        <TabsContent value="degrees" className="space-y-4">
          <AdminDegreeOrders />
        </TabsContent>

        <TabsContent value="categories" className="space-y-4">
          <AdminCategories />
        </TabsContent>

        <TabsContent value="stock" className="space-y-4">
          <AdminStock />
        </TabsContent>

        <TabsContent value="reviews" className="space-y-4">
          <AdminReviews />
        </TabsContent>

        <TabsContent value="home" className="space-y-4">
          <AdminHome />
        </TabsContent>

        <TabsContent value="ai" className="space-y-4">
          <AdminAI />
        </TabsContent>

        <TabsContent value="analytics" className="space-y-4">
          <AdminAnalytics />
        </TabsContent>

        <TabsContent value="support" className="space-y-4">
          <AdminSupport />
        </TabsContent>

        <TabsContent value="inventory" className="space-y-4">
          <AdminInventory />
        </TabsContent>

        <TabsContent value="chat" className="space-y-4">
          <AdminChat />
        </TabsContent>

        <TabsContent value="pipeline" className="space-y-4">
          <AdminBusinessPipeline />
        </TabsContent>

        <TabsContent value="export" className="space-y-4">
          <AdminExport />
        </TabsContent>

        <TabsContent value="secrets" className="space-y-4">
          <AdminSecrets />
        </TabsContent>

        <TabsContent value="documentation" className="space-y-4">
          <AdminDocumentation />
        </TabsContent>

        <TabsContent value="relations" className="space-y-4">
          <AdminProductRelations />
        </TabsContent>
        </Tabs>
    </div>
  );
}