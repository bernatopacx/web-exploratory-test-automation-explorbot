export type LocatorConfig = {
  kind: "placeholder" | "role" | "text" | "css";
  value?: string;
  role?: string;
  name?: string;
};

export type AppConfig = {
  id: string;
  displayName: string;
  /** Suffix for per-app GitHub variables/secrets, e.g. APP_BASE_URL_<envKey>. Defaults to the upper-cased id. */
  envKey?: string;
  /** App this one was cloned from (documentation only). */
  cloneOf?: string;
  baseUrl: string;
  /** Hostnames treated as production; runs against them are refused unless ALLOW_PRODUCTION_RUN=true. */
  productionHosts?: string[];
  jira: { projectKey: string; boardId: number };
  sourceRepository?: { repository: string; baseRef: string; diffBase?: string; headRef?: string; path?: string };
  sourceRepositories?: Array<{
    id: string;
    repository: string;
    ref: string;
    path: string;
    diffBase?: string;
    headRef?: string;
  }>;
  capabilities: string[];
  auth: { required: boolean; storageState?: string };
  ignoredConsoleErrorPatterns?: string[];
  locators: {
    primaryInput: LocatorConfig;
    sendButton: LocatorConfig;
    sidebarButton?: LocatorConfig;
    sidebarLinks?: string[];
  };
  exploration: {
    allowGeneration: boolean;
    maxActions: number;
    maxDurationMs: number;
    safePathPrefixes: string[];
  };
  explorbot?: {
    targetPath?: string;
    maxTests?: number;
    knowledgeFile?: string;
    allowedActions?: string[];
  };
};
