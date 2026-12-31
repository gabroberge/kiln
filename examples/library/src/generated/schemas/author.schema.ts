// GENERATED CODE - DO NOT MODIFY
import type { Type } from "arktype";
import { type } from "arktype";

export interface CreateAuthor {
	name: string;
	bornIn?: number | null;
}

export const createAuthorSchema: Type<CreateAuthor> = type({
	name: "/\\S/ & string <= 120",
	"bornIn?": "number.integer >= 1000 | null"
});

export type UpdateAuthor = Partial<CreateAuthor>;

export const updateAuthorSchema: Type<UpdateAuthor> = createAuthorSchema.partial();
