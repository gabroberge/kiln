// GENERATED CODE - DO NOT MODIFY
import type { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from "sequelize";
import { AllowNull, AutoIncrement, BelongsTo, Column, CreatedAt, DataType, Default, ForeignKey, Model, PrimaryKey, Table, Unique, UpdatedAt } from "sequelize-typescript";

import { Category } from "./category.model.ts";

@Table({ tableName: "products", timestamps: true })
export class Product extends Model<InferAttributes<Product>, InferCreationAttributes<Product>> {
	@PrimaryKey
	@AutoIncrement
	@Column({ type: DataType.INTEGER })
	declare id: CreationOptional<number>;

	@AllowNull(false)
	@Column({ type: DataType.STRING(120) })
	declare name: string;

	@AllowNull(false)
	@Unique
	@Column({ type: DataType.STRING(32) })
	declare sku: string;

	@AllowNull(false)
	@Column({ type: DataType.DOUBLE })
	declare price: number;

	@AllowNull(false)
	@Default("draft")
	@Column({ type: DataType.ENUM("draft", "on-sale", "retired") })
	declare status: CreationOptional<"draft" | "on-sale" | "retired">;

	@AllowNull(false)
	@Default(0)
	@Column({ type: DataType.INTEGER })
	declare stock: CreationOptional<number>;

	@AllowNull(true)
	@Column({ field: "discontinued_on", type: DataType.DATE })
	declare discontinuedOn: CreationOptional<Date | null>;

	@ForeignKey(() => Category)
	@AllowNull(false)
	@Column({ field: "category_id", type: DataType.INTEGER })
	declare categoryId: number;

	@AllowNull(false)
	@Default(1)
	@Column({ type: DataType.INTEGER })
	declare version: CreationOptional<number>;

	@CreatedAt
	@Column({ field: "created_at", type: DataType.DATE })
	declare createdAt: CreationOptional<Date>;

	@UpdatedAt
	@Column({ field: "updated_at", type: DataType.DATE })
	declare updatedAt: CreationOptional<Date>;

	@BelongsTo(() => Category, "categoryId")
	declare category?: NonAttribute<Category>;
}
