import { describe, expect, it } from "vitest";
import type { Expense } from "@expense/shared";
import {
  EXPENSE_COLUMNS,
  EXPENSE_PLACEHOLDERS,
  expenseToBindings,
} from "./mappers";

const sample: Expense = {
  id: "a",
  groupId: "g",
  amount: 10,
  currency: "BDT",
  category: "Food",
  note: "",
  paymentMethod: null,
  source: "text",
  rawInput: "",
  receiptKey: null,
  spentAt: "2026-01-01T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  deletedAt: null,
} as Expense;

describe("expense insert shape", () => {
  it("columns, placeholders and bindings have the same count", () => {
    const cols = EXPENSE_COLUMNS.split(",").length;
    expect(EXPENSE_PLACEHOLDERS.split(",").length).toBe(cols);
    expect(expenseToBindings(sample).length).toBe(cols);
  });
});
