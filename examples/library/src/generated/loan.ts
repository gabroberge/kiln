// GENERATED CODE - DO NOT MODIFY
import type { Book } from "./book.ts";

export interface Loan {
	id: string;
	borrower: string;
	dueOn: string;
	renewals: number;
	returned: boolean;
	book: Book["id"];
}
