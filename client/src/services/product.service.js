import api from "@/services/api.service";

// Create a new product
export const createProduct = async (formData) => {
  try {
    const response = await api.post("/products", formData);

    return response.data;
  } catch (error) {
    console.error(
      "Create product error:",
      error.response?.data || error
    );

    throw error;
  }
};


export const getProducts = async ({
  category,
  search,
  sort,
  page = 1,
  limit,
} = {}) => {
  try {
    const params = new URLSearchParams();

    if (category) params.append("category", category);
    if (search) params.append("search", search);
    if (sort) params.append("sort", sort);
    if (limit) params.append("limit", limit);

    params.append("page", page);

    const response = await api.get(`/products?${params.toString()}`);

    const products = response.data.data.map((product) => ({
      id: product._id,
      title: product.name,
      image: product.images?.[0]?.url || "",
      // price = what the customer pays, mrp = original price before discount
      price: product.finalPrice ?? product.price,
      mrp: product.price,
      discount: product.discountPercent || 0,
      rating: product.ratings?.average || 0,
      ratingCount: product.ratings?.count || 0,
      category: product.category,
      description: product.description,
    }));

    return {
      products,
      pagination: response.data.pagination || {
        page: 1,
        totalPages: 1,
        total: products.length,
      },
    };
  } catch (error) {
    console.error(
      "Error fetching products:",
      error.response?.data || error.message,
    );

    return {
      products: [],
      pagination: { page: 1, totalPages: 1, total: 0 },
    };
  }
};

export const getProductById = async (id) => {
  try {
    const response = await api.get(`/products/${id}`);

    const product = response.data.data;

    return {
      id: product._id,
      title: product.name,
      image: product.images?.[0]?.url || "",
      // price = what the customer pays, mrp = original price before discount
      price: product.finalPrice ?? product.price,
      mrp: product.price,
      discount: product.discountPercent || 0,
      rating: product.ratings?.average || 0,
      ratingCount: product.ratings?.count || 0,
      description: product.description,
      category: product.category,
      stock: product.stock,
    };
  } catch (error) {
    console.error(
      "Error fetching product:",
      error.response?.data || error.message,
    );

    return null;
  }
};
// Get All Categories

export const getCategories = async () => {
  try {
    const response = await api.get("/products/categories")

    // The API can answer with something unexpected (e.g. a hosting error page)
    const categories = response.data?.data;

    return Array.isArray(categories) ? categories : [];
  } catch (error) {
    console.error("Error fetching categories:",
      error.response?.data || error.message);
    return [];
  }
};

// Get a page of products for the Admin Panel
export const getAdminProducts = async ({ page = 1, limit, search } = {}) => {
  try {
    const response = await api.get("/products/admin", {
      params: { page, limit, search: search || undefined },
    });

    return {
      products: response.data.data,
      pagination: response.data.pagination,
    };
  } catch (error) {
    console.error(
      "Get admin products error:",
      error.response?.data || error
    );

    throw error;
  }
};

export const getAdminProductById = async (id) => {
  try {
    const response = await api.get(`/products/admin/${id}`);

    return response.data.data;
  } catch (error) {
    console.error(
      "Get admin product error:",
      error.response?.data || error
    );

    throw error;
  }
};

// Delete a product
export const deleteProduct = async (productId) => {
  try {
    const response = await api.delete(`/products/${productId}`);

    return response.data;
  } catch (error) {
    console.error(
      "Delete product error:",
      error.response?.data || error
    );

    throw error;
  }
};

// Update a product
export const updateProduct = async (productId, formData) => {
  try {
    const response = await api.patch(
      `/products/${productId}`,
      formData
    );

    return response.data;
  } catch (error) {
    console.error(
      "Update product error:",
      error.response?.data || error
    );

    throw error;
  }
};

// Set the discount (in %) of a single product
export const setProductDiscount = async (productId, discountPercent) => {
  const response = await api.patch(`/products/${productId}/discount`, {
    discountPercent,
  });

  return response.data;
};

// Apply one discount to all products, a category, or chosen products
export const setBulkDiscount = async ({ scope, category, discountPercent }) => {
  const response = await api.patch("/products/admin/discounts", {
    scope,
    category,
    discountPercent,
  });

  return response.data;
};
