import type {
  ThemeSettings,
  themeApiVersion,
} from "../../../packages/content-contract/src/theme.js";

// Only *Html fields are markup. Text and resolved URLs still need escaping.
export interface ArticleView {
  id: string;
  title: string;
  url: string;
  excerpt: string;
  date?: string;
  coverUrl?: string;
  topicsHtml: string;
}

export interface HomeView {
  title: string;
  settings: Readonly<ThemeSettings>;
  articles: readonly ArticleView[];
  profileHtml: string;
}

export interface DocumentView {
  kind: "article" | "page";
  id: string;
  title: string;
  homeUrl: string;
  topicsHtml: string;
  contentHtml: string;
  commentsHtml: string;
}

export interface ThemeV1 {
  apiVersion: typeof themeApiVersion;
  styles: string;
  subscriptionDialog?: boolean;
  listOnlySummary?: boolean;
  header?(settings: Readonly<ThemeSettings>, route: string): string;
  categoryMark?(index: number): string;
  home(view: HomeView): string;
  document(view: DocumentView): string;
  friends?(
    items: readonly {
      name: string;
      url: string;
      avatarUrl?: string;
      description?: string;
    }[],
  ): string;
}

export type ThemeLayout = Omit<ThemeV1, "apiVersion" | "styles">;
