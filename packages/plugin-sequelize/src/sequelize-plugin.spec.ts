import { standardConstraints } from "@gabroberge/kiln-core/constraints";
import type { ResourceDocument } from "@gabroberge/kiln-core/engine";
import { generate } from "@gabroberge/kiln-core/engine";
import type { RelationalPluginOptions } from "@gabroberge/kiln-plugin-relational";
import { relationalPlugin } from "@gabroberge/kiln-plugin-relational";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SequelizePluginOptions } from "./sequelize-plugin.ts";
import { sequelizePlugin } from "./sequelize-plugin.ts";

interface ProjectOptions {
	relational?: RelationalPluginOptions;
	sequelize?: SequelizePluginOptions;
}

interface RawResource {
	readonly entity: string;
	readonly [key: string]: unknown;
}

const CATEGORY = {
	entity: "Category",
	fields: { name: { required: true, type: "string", validate: [{ maxLength: 60 }] } },
	generate: { sequelize: true },
	identity: { id: true }
};

const PRODUCT = {
	entity: "Product",
	enums: { status: { typeName: "ProductStatus", values: ["draft", "on-sale"] } },
	fields: {
		categoryId: { references: { inverse: "products", resource: "Category" }, required: true, type: "integer" },
		discontinuedOn: { nullable: true, type: "datetime" },
		sku: { required: true, type: "string", unique: true },
		status: { default: "draft", enum: "status", type: "enum" }
	},
	generate: { sequelize: true },
	identity: { id: true },
	table: "products",
	timestamps: true
};

const PRODUCT_MODEL = `// GENERATED CODE - DO NOT MODIFY
import type { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from "sequelize";
import { AllowNull, AutoIncrement, BelongsTo, Column, CreatedAt, DataType, Default, ForeignKey, Model, PrimaryKey, Table, Unique, UpdatedAt } from "sequelize-typescript";

import { Category } from "./category.model";

@Table({ tableName: "products", timestamps: true })
export class Product extends Model<InferAttributes<Product>, InferCreationAttributes<Product>> {
	@PrimaryKey
	@AutoIncrement
	@Column({ type: DataType.INTEGER })
	declare id: CreationOptional<number>;

	@ForeignKey(() => Category)
	@AllowNull(false)
	@Column({ field: "category_id", type: DataType.INTEGER })
	declare categoryId: number;

	@AllowNull(true)
	@Column({ field: "discontinued_on", type: DataType.DATE })
	declare discontinuedOn: CreationOptional<Date | null>;

	@AllowNull(false)
	@Unique
	@Column({ type: DataType.STRING })
	declare sku: string;

	@AllowNull(false)
	@Default("draft")
	@Column({ type: DataType.ENUM("draft", "on-sale") })
	declare status: CreationOptional<"draft" | "on-sale">;

	@CreatedAt
	@Column({ field: "created_at", type: DataType.DATE })
	declare createdAt: CreationOptional<Date>;

	@UpdatedAt
	@Column({ field: "updated_at", type: DataType.DATE })
	declare updatedAt: CreationOptional<Date>;

	@BelongsTo(() => Category, "categoryId")
	declare category?: NonAttribute<Category>;
}
`;

const CATEGORY_MODEL = `// GENERATED CODE - DO NOT MODIFY
import type { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from "sequelize";
import { AllowNull, AutoIncrement, Column, DataType, HasMany, Model, PrimaryKey, Table } from "sequelize-typescript";

import { Product } from "./product.model";

@Table({ tableName: "category", timestamps: false })
export class Category extends Model<InferAttributes<Category>, InferCreationAttributes<Category>> {
	@PrimaryKey
	@AutoIncrement
	@Column({ type: DataType.INTEGER })
	declare id: CreationOptional<number>;

	@AllowNull(false)
	@Column({ type: DataType.STRING(60) })
	declare name: string;

	@HasMany(() => Product, "categoryId")
	declare products?: NonAttribute<Product[]>;
}
`;

const MODELS = `// GENERATED CODE - DO NOT MODIFY
import type { ModelCtor } from "sequelize-typescript";

import { Category } from "./category.model";
import { Product } from "./product.model";

export const models: ModelCtor[] = [Category, Product];
`;

function document(raw: RawResource): ResourceDocument {
	return { raw, sourceFile: `resources/${raw.entity.toLowerCase()}.yaml` };
}

describe("sequelize plugin", () => {
	let project: string;

	function generateModels(raws: readonly RawResource[], options: ProjectOptions = {}): void {
		generate({
			documents: raws.map(document),
			plugins: [standardConstraints(), relationalPlugin(options.relational), sequelizePlugin(options.sequelize)],
			repoRoot: project,
			srcRoot: "src"
		});
	}

	function read(relativePath: string): string {
		return fs.readFileSync(path.join(project, relativePath), "utf8");
	}

	beforeEach(() => {
		project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "kiln-sequelize-")));
	});

	afterEach(() => {
		fs.rmSync(project, { force: true, recursive: true });
	});

	it("generates the model of a resource with its columns and what it belongs to", () => {
		expect.assertions(1);

		generateModels([CATEGORY, PRODUCT]);

		expect(read("src/models/product.model.ts")).toBe(PRODUCT_MODEL);
	});

	it("gives a referenced model the collection its references name", () => {
		expect.assertions(1);

		generateModels([CATEGORY, PRODUCT]);

		expect(read("src/models/category.model.ts")).toBe(CATEGORY_MODEL);
	});

	it("lists the generated models", () => {
		expect.assertions(1);

		generateModels([CATEGORY, PRODUCT]);

		expect(read("src/models/index.ts")).toBe(MODELS);
	});

	it("generates nothing when no resource asks for a model", () => {
		expect.assertions(1);

		generateModels([{ ...CATEGORY, generate: {} }]);

		expect(fs.existsSync(path.join(project, "src/models"))).toBe(false);
	});

	it("stores identifiers and references as UUIDs when the tables use them", () => {
		expect.assertions(2);

		const fields = { categoryId: { references: { resource: "Category" }, required: true, type: "string" } };

		generateModels([CATEGORY, { ...PRODUCT, fields }], { relational: { identifier: "uuid" } });

		const model = read("src/models/product.model.ts");

		expect(model).toContain(
			"\t@PrimaryKey\n\t@Default(DataType.UUIDV4)\n\t@Column({ type: DataType.UUID })\n\tdeclare id: CreationOptional<string>;"
		);
		expect(model).toContain(
			'@Column({ field: "category_id", type: DataType.UUID })\n\tdeclare categoryId: string;'
		);
	});

	it("does not import the model itself for a reference to its own table", () => {
		expect.assertions(2);

		const fields = { parentId: { references: { resource: "Category" }, type: "integer" } };

		generateModels([{ ...CATEGORY, fields }]);

		const model = read("src/models/category.model.ts");

		expect(model).toContain('@BelongsTo(() => Category, "parentId")\n\tdeclare parent?: NonAttribute<Category>;');
		expect(model).not.toContain('from "./category.model"');
	});

	it("writes the models where and how the options say", () => {
		expect.assertions(1);

		generateModels([CATEGORY, PRODUCT], { sequelize: { directory: "db/models", importExtension: ".js" } });

		expect(read("src/db/models/index.ts")).toContain('import { Category } from "./category.model.js";');
	});

	it("refuses a reference to a resource no model is generated for", () => {
		expect.assertions(1);

		expect(() => {
			generateModels([{ ...CATEGORY, generate: {} }, PRODUCT]);
		}).toThrow('references "Category", which does not set generate.sequelize');
	});

	it("needs the relational plugin", () => {
		expect.assertions(1);

		expect(() => {
			generate({
				documents: [document(CATEGORY)],
				plugins: [standardConstraints(), sequelizePlugin()],
				repoRoot: project,
				srcRoot: "src"
			});
		}).toThrow(/relational\.conventions/);
	});
});
