import { apiRequest } from "../api/client";

export type BlogCategory = "Article" | "Tutorial" | "Experience";

export const blogCategories: { id: BlogCategory; label: string }[] = [
  { id: "Article", label: "Article" },
  { id: "Tutorial", label: "Tutorial" },
  { id: "Experience", label: "Club experience" },
];

export function categoryLabel(category: BlogCategory): string {
  return blogCategories.find((option) => option.id === category)?.label ?? category;
}

export interface BlogPostSummary {
  id: string;
  title: string;
  summary: string;
  category: BlogCategory;
  author: string;
  publishedAt: string;
  updatedAt: string | null;
}

export interface BlogPost extends BlogPostSummary {
  body: string;
}

export interface BlogPostInput {
  title: string;
  summary: string;
  category: BlogCategory;
  body: string;
}

const organizerBlog = "/api/organizer/blog";

export const blogApi = {
  list: (category?: BlogCategory) => apiRequest<BlogPostSummary[]>("GET", `/api/blog${category ? `?category=${category}` : ""}`),
  get: (id: string) => apiRequest<BlogPost>("GET", `/api/blog/${encodeURIComponent(id)}`),
  publish: (input: BlogPostInput) => apiRequest<BlogPost>("POST", organizerBlog, input),
  edit: (id: string, input: BlogPostInput) => apiRequest<BlogPost>("PUT", `${organizerBlog}/${encodeURIComponent(id)}`, input),
  remove: (id: string) => apiRequest<void>("DELETE", `${organizerBlog}/${encodeURIComponent(id)}`),
};
