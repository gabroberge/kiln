// GENERATED CODE - DO NOT MODIFY
import type { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from "sequelize";
import { AllowNull, AutoIncrement, Column, DataType, Default, HasMany, Model, PrimaryKey, Table } from "sequelize-typescript";

import { Product } from "./product.model.ts";

@Table({ tableName: "categories", timestamps: false })
export class Category extends Model<InferAttributes<Category>, InferCreationAttributes<Category>> {
	@PrimaryKey
	@AutoIncrement
	@Column({ type: DataType.INTEGER })
	declare id: CreationOptional<number>;

	@AllowNull(false)
	@Column({ type: DataType.STRING(60) })
	declare name: string;

	@AllowNull(false)
	@Default(0)
	@Column({ type: DataType.INTEGER })
	declare position: CreationOptional<number>;

	@HasMany(() => Product, "categoryId")
	declare products?: NonAttribute<Product[]>;
}
