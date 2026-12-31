// GENERATED CODE - DO NOT MODIFY
import type { Type } from "arktype";
import { type } from "arktype";

export interface CreateLoan {
	borrower: string;
	dueOn: string;
	renewals?: number;
	returned?: boolean;
}

export const createLoanSchema: Type<CreateLoan> = type({
	borrower: "/\\S/",
	dueOn: "string.date.iso",
	"renewals?": "number.integer >= 0 & number.integer <= 2",
	"returned?": "boolean"
});

export type UpdateLoan = Partial<CreateLoan>;

export const updateLoanSchema: Type<UpdateLoan> = createLoanSchema.partial();
