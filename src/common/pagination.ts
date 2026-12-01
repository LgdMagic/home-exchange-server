export function pageArgs(page?: number, pageSize?: number): {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
} {
  const resolvedPage = page ?? 1;
  const resolvedPageSize = pageSize ?? 20;
  return {
    page: resolvedPage,
    pageSize: resolvedPageSize,
    skip: (resolvedPage - 1) * resolvedPageSize,
    take: resolvedPageSize,
  };
}
