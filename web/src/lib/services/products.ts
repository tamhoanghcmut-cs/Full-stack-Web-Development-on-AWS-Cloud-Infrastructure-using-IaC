import { db } from "../db";
export type ProductDTO = {
  id: string;
  name: string;
  description: string;
  priceVnd: number;
  imageUrl: string | null;
  stockQuantity: number;
};

type ProductRecord = {
  id: string;
  name: string;
  description: string | null;
  priceVnd: number;
  stock: number;
  imageUrl: string | null;
};

function toProductDTO(product: ProductRecord): ProductDTO {
  return {
    id: product.id,
    name: product.name,
    description: product.description ?? "",
    priceVnd: Number(product.priceVnd),
    imageUrl: product.imageUrl,
    stockQuantity: product.stock,
  };
}

export async function listProducts(): Promise<ProductDTO[]> {
  const products = await db.product.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      description: true,
      priceVnd: true,
      stock: true,
      imageUrl: true,
    },
  });

  return products.map(toProductDTO);
}

export async function getProductById(id: string): Promise<ProductDTO | null> {
  const trimmedId = id.trim();
  if (!trimmedId) {
    return null;
  }

  const product = await db.product.findUnique({
    where: { id: trimmedId },
    select: {
      id: true,
      name: true,
      description: true,
      priceVnd: true,
      stock: true,
      imageUrl: true,
    },
  });

  return product ? toProductDTO(product) : null;
}