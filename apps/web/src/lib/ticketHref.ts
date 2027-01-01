/** A ticket's own page: what it asks, and its launch. */
export const ticketHref = (identifier: string): string => `/ticket/${encodeURIComponent(identifier)}`;
