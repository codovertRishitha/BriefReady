import {
  ArrowRight,
  Building2,
  FolderLock,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, Card, Spinner } from '../components/ui/Primitives';
import { api } from '../lib/api';
import { AnalysisStatus, NormalizedProjectRole } from '../types';

type HubFilter = 'ALL' | 'OWNED' | 'SHARED' | 'WORKSPACE';

interface HubProject {
  id: string;
  projectTitle: string;
  status: AnalysisStatus;
  memberRole: NormalizedProjectRole;
  isOwner: boolean;
  workspaceId: string | null;
  workspaceName: string | null;
  memberCount: number;
  pendingRequestCount: number;
  createdAt: string;
  updatedAt: string;
}

interface HubPendingRequest {
  id: string;
  analysisId: string;
  projectTitle: string;
  workspaceId: string | null;
  workspaceName: string | null;
  message: string;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
}

interface CollaborationHubResponse {
  projects: HubProject[];
  pendingAccessRequests: HubPendingRequest[];
}

function roleLabel(role: NormalizedProjectRole): string {
  switch (role) {
    case 'PROJECT_OWNER':
      return 'Project Owner';
    case 'EDITOR':
      return 'Editor';
    case 'CLIENT_REVIEWER':
      return 'Client / Reviewer';
    case 'VIEWER':
    default:
      return 'Viewer';
  }
}

function roleBadgeVariant(role: NormalizedProjectRole): 'green' | 'brand' | 'amber' | 'neutral' {
  switch (role) {
    case 'PROJECT_OWNER':
      return 'green';
    case 'EDITOR':
      return 'brand';
    case 'CLIENT_REVIEWER':
      return 'amber';
    case 'VIEWER':
    default:
      return 'neutral';
  }
}

function statusBadgeVariant(status: AnalysisStatus): 'green' | 'brand' | 'neutral' {
  if (status === 'READY') return 'green';
  if (status === 'IN_REVIEW') return 'brand';
  return 'neutral';
}

export function CollaborationHubPage() {
  const [data, setData] = useState<CollaborationHubResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<HubFilter>('ALL');
  const [search, setSearch] = useState('');

  const loadHub = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<CollaborationHubResponse>('/collaboration/hub');
      setData({
        projects: Array.isArray(res?.projects) ? res.projects : [],
        pendingAccessRequests: Array.isArray(res?.pendingAccessRequests)
          ? res.pendingAccessRequests
          : [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load collaboration hub');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const counts = useMemo(() => {
    const projects = data?.projects ?? [];
    return {
      ALL: projects.length,
      OWNED: projects.filter((p) => p.isOwner).length,
      SHARED: projects.filter((p) => !p.isOwner).length,
      WORKSPACE: projects.filter((p) => Boolean(p.workspaceId)).length,
    };
  }, [data]);

  const filteredProjects = useMemo(() => {
    const projects = data?.projects ?? [];
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (filter === 'OWNED' && !p.isOwner) return false;
      if (filter === 'SHARED' && p.isOwner) return false;
      if (filter === 'WORKSPACE' && !p.workspaceId) return false;
      if (q) {
        const titleMatch = p.projectTitle.toLowerCase().includes(q);
        const wsMatch = (p.workspaceName || '').toLowerCase().includes(q);
        if (!titleMatch && !wsMatch) return false;
      }
      return true;
    });
  }, [data, filter, search]);

  const filterTabs: Array<{ key: HubFilter; label: string; count: number }> = [
    { key: 'ALL', label: 'All Projects', count: counts.ALL },
    { key: 'OWNED', label: 'Owned by me', count: counts.OWNED },
    { key: 'SHARED', label: 'Shared with me', count: counts.SHARED },
    { key: 'WORKSPACE', label: 'Workspace projects', count: counts.WORKSPACE },
  ];

  return (
    <AppShell
      title="Collaboration"
      subtitle="Discover projects you can access and review pending access requests."
      actions={
        <Link to="/workspaces">
          <Button variant="secondary" size="sm">
            <Building2 className="h-3.5 w-3.5" />
            Workspaces
          </Button>
        </Link>
      }
    >
      {loading ? (
        <Spinner label="Loading collaboration hub..." />
      ) : error ? (
        <Card className="p-8 text-center">
          <p className="text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>
          <Button className="mt-4" size="sm" onClick={() => void loadHub()}>
            Retry
          </Button>
        </Card>
      ) : (
        <div className="space-y-8">
          {/* Permission Clarity Notice */}
          <Card className="p-4 bg-surface-subtle/40">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />
                <p className="text-xs text-ink-secondary">
                  Projects appear here only when you own them or have been explicitly granted
                  project-level access. Workspace membership alone does not grant access to a
                  project.
                </p>
              </div>
              <Link
                to="/workspaces"
                className="shrink-0 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
              >
                Manage workspaces →
              </Link>
            </div>
          </Card>

          {/* Pending Access Requests Summary (Owner-authorized only) */}
          <section aria-labelledby="pending-requests-heading">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-brand-500" />
                <h2 id="pending-requests-heading" className="text-base font-semibold text-ink">
                  Pending Access Requests
                </h2>
                <Badge variant={data && data.pendingAccessRequests.length > 0 ? 'amber' : 'neutral'}>
                  {data?.pendingAccessRequests.length ?? 0}
                </Badge>
              </div>
            </div>

            {!data || data.pendingAccessRequests.length === 0 ? (
              <Card className="p-5">
                <p className="text-xs text-ink-secondary">
                  No pending access requests to review. When workspace members request access to a
                  project you own, they will appear here.
                </p>
              </Card>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {data.pendingAccessRequests.map((req) => (
                  <Card key={req.id} className="p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-ink">
                            {req.user.name || req.user.email}
                          </span>
                          <Badge variant="amber">Pending Review</Badge>
                        </div>
                        {req.user.email && req.user.name && (
                          <p className="text-xs text-ink-muted">{req.user.email}</p>
                        )}
                        <p className="mt-1.5 text-xs text-ink-secondary">
                          Project:{' '}
                          <span className="font-medium text-ink">{req.projectTitle}</span>
                          {req.workspaceName && (
                            <span className="text-ink-muted"> · {req.workspaceName}</span>
                          )}
                        </p>
                        {req.message && (
                          <p className="mt-1.5 rounded-lg border border-line bg-surface-subtle/50 px-2.5 py-1.5 text-xs italic text-ink-secondary">
                            &ldquo;{req.message}&rdquo;
                          </p>
                        )}
                      </div>
                      <Link
                        to={`/analyses/${req.analysisId}/collaboration`}
                        className="shrink-0"
                      >
                        <Button size="sm" variant="secondary">
                          Review in Access &amp; Members
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>

          {/* Project Discovery & Filters */}
          <section aria-labelledby="accessible-projects-heading" className="space-y-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-brand-500" />
                <h2 id="accessible-projects-heading" className="text-base font-semibold text-ink">
                  Accessible Projects
                </h2>
              </div>

              <div className="relative w-full lg:w-72">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter by project or workspace..."
                  aria-label="Filter projects"
                  className="w-full rounded-lg border border-line bg-surface-elevated pl-9 pr-3 py-1.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Project grouping filters">
              {filterTabs.map((t) => {
                const active = filter === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(t.key)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-brand-500 bg-brand-600 text-white'
                        : 'border-line bg-surface-elevated text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                    }`}
                  >
                    <span>{t.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-surface-subtle text-ink-muted'
                      }`}
                    >
                      {t.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {filteredProjects.length === 0 ? (
              <Card className="p-10 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-surface-subtle text-ink-muted">
                  <FolderLock className="h-5 w-5" />
                </div>
                <h3 className="mt-3 text-sm font-semibold text-ink">
                  {counts.ALL === 0 ? 'No accessible projects yet' : 'No projects match this filter'}
                </h3>
                <p className="mt-1 text-xs text-ink-secondary">
                  {counts.ALL === 0
                    ? 'Create a new project analysis or accept a project invitation to collaborate.'
                    : 'Try switching filters or clearing your search query.'}
                </p>
                {counts.ALL === 0 && (
                  <div className="mt-4 flex justify-center gap-2">
                    <Link to="/dashboard">
                      <Button size="sm">Create Analysis</Button>
                    </Link>
                    <Link to="/workspaces">
                      <Button variant="secondary" size="sm">
                        Browse Workspaces
                      </Button>
                    </Link>
                  </div>
                )}
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {filteredProjects.map((project) => (
                  <Card
                    key={project.id}
                    className="p-5 flex flex-col justify-between hover:border-line-strong transition-colors"
                  >
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-ink">{project.projectTitle}</h3>
                        <Badge variant={statusBadgeVariant(project.status)}>
                          {project.status.replace('_', ' ')}
                        </Badge>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <Badge variant={roleBadgeVariant(project.memberRole)}>
                          {roleLabel(project.memberRole)}
                        </Badge>
                        {project.workspaceName ? (
                          <Badge variant="neutral">
                            <Building2 className="h-3 w-3 mr-1" />
                            {project.workspaceName}
                          </Badge>
                        ) : (
                          <Badge variant="neutral">Private Project</Badge>
                        )}
                        {project.pendingRequestCount > 0 && (
                          <Badge variant="amber">
                            {project.pendingRequestCount} pending request
                            {project.pendingRequestCount > 1 ? 's' : ''}
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                      <span className="text-[11px] text-ink-muted">
                        {project.memberCount} collaborator{project.memberCount === 1 ? '' : 's'} ·
                        Updated {new Date(project.updatedAt).toLocaleDateString()}
                      </span>
                      <Link to={`/analyses/${project.id}/collaboration`}>
                        <Button size="sm">
                          Open Collaboration
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
