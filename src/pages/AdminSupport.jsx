import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Bug, AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';

const PRIORITIES = [
  { value: 'low', label: 'Basse' },
  { value: 'normal', label: 'Normale' },
  { value: 'high', label: 'Haute' },
  { value: 'urgent', label: 'Urgente (ventes bloquées)' },
];
const STATUS_LABEL = { open: 'Ouvert', in_progress: 'En cours', resolved: 'Résolu' };
const STATUS_VARIANT = { open: 'destructive', in_progress: 'default', resolved: 'secondary' };

export default function AdminSupport() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ title: '', description: '', priority: 'normal', page_url: '' });
  const [filter, setFilter] = useState('open');

  const { data: tickets = [], isLoading } = useQuery({
    queryKey: ['supportTickets', filter],
    queryFn: async () =>
      (await base44.functions.invoke('listSupportTickets', filter === 'all' ? {} : { status: filter })).data,
  });

  const createMutation = useMutation({
    mutationFn: async () => (await base44.functions.invoke('createSupportTicket', form)).data,
    onSuccess: () => {
      toast.success('Bug envoyé au support, une alerte e-mail est partie.');
      setForm({ title: '', description: '', priority: 'normal', page_url: '' });
      queryClient.invalidateQueries({ queryKey: ['supportTickets'] });
    },
    onError: (e) => toast.error(`Envoi impossible : ${e.data?.error || e.message}`),
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }) => (await base44.functions.invoke('updateSupportTicket', { id, status })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['supportTickets'] }),
    onError: (e) => toast.error(e.data?.error || e.message),
  });

  const submit = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return toast.error('Indiquez un titre');
    createMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Bug className="w-5 h-5" /> Signaler un bug</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <Label htmlFor="sup-title">Que se passe-t-il ?</Label>
              <Input id="sup-title" value={form.title} maxLength={200}
                placeholder="Ex. : impossible d'enregistrer la quantité du tablier VMI"
                onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="sup-desc">Détails (étapes, message d'erreur, produit concerné)</Label>
              <Textarea id="sup-desc" rows={4} value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label>Priorité</Label>
                <Select value={form.priority} onValueChange={(v) => setForm({ ...form, priority: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PRIORITIES.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="sup-url">Page concernée (facultatif)</Label>
                <Input id="sup-url" value={form.page_url} placeholder="https://artroyal.fr/..."
                  onChange={(e) => setForm({ ...form, page_url: e.target.value })} />
              </div>
            </div>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Envoyer au support
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle>Tickets et alertes</CardTitle>
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="open">Ouverts</SelectItem>
              <SelectItem value="in_progress">En cours</SelectItem>
              <SelectItem value="resolved">Résolus</SelectItem>
              <SelectItem value="all">Tous</SelectItem>
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoading && <p className="text-sm text-muted-foreground">Chargement…</p>}
          {!isLoading && tickets.length === 0 && (
            <p className="text-sm text-muted-foreground flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> Rien à signaler.
            </p>
          )}
          {tickets.map((t) => (
            <div key={t.id} className="border border-border p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {t.kind === 'alert'
                  ? <Badge variant="destructive" className="gap-1"><AlertTriangle className="w-3 h-3" /> Alerte {t.source}</Badge>
                  : <Badge className="gap-1"><Bug className="w-3 h-3" /> Bug</Badge>}
                <Badge variant={STATUS_VARIANT[t.status]}>{STATUS_LABEL[t.status] || t.status}</Badge>
                <Badge variant="outline">{t.priority}</Badge>
                {t.occurrences > 1 && <Badge variant="outline">×{t.occurrences}</Badge>}
                <span className="text-xs text-muted-foreground ml-auto">
                  {new Date(t.last_seen_at || t.created_at).toLocaleString('fr-FR')}
                </span>
              </div>
              <p className="font-medium break-words">{t.title}</p>
              {t.description && (
                <pre className="text-xs whitespace-pre-wrap break-words bg-muted p-2 max-h-40 overflow-auto">{t.description}</pre>
              )}
              <div className="text-xs text-muted-foreground break-all">
                {t.reporter_email && <>Par {t.reporter_email} · </>}{t.page_url}
              </div>
              <div className="flex gap-2">
                {t.status !== 'in_progress' && t.status !== 'resolved' && (
                  <Button size="sm" variant="outline" onClick={() => statusMutation.mutate({ id: t.id, status: 'in_progress' })}>En cours</Button>
                )}
                {t.status !== 'resolved' && (
                  <Button size="sm" onClick={() => statusMutation.mutate({ id: t.id, status: 'resolved' })}>Résolu</Button>
                )}
                {t.status === 'resolved' && (
                  <Button size="sm" variant="outline" onClick={() => statusMutation.mutate({ id: t.id, status: 'open' })}>Rouvrir</Button>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
