import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { ProductGrid } from "@/components/common/Product";
import Pagination from "@/components/common/Pagination";

import { getProducts } from "@/services/product.service";

const categoryTitles = {
  electronics: "Electronics",
  jewelery: "Jewellery",
  "men's clothing": "Men's Clothing",
  "women's clothing": "Women's Clothing",
  mobiles: "Mobiles",
  home: "Home",
  beauty: "Beauty",
  appliances: "Appliances",
  sports: "Sports",
  books: "Books",
  groceries: "Groceries",
  watches: "Watches",
  accessories: "Accessories",
  gaming: "Gaming",
  offers: "Offers",
};

const PAGE_SIZE = 12;

// UI sort option -> API sort value
const SORT_OPTIONS = {
  featured: "newest",
  low: "price_asc",
  high: "price_desc",
  rating: "rating",
};

const Products = () => {
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    totalPages: 1,
    total: 0,
  });
  const [loading, setLoading] = useState(true);

  const [searchParams, setSearchParams] = useSearchParams();

  const category = searchParams.get("category");
  const search = searchParams.get("search") || "";
  const sortBy = SORT_OPTIONS[searchParams.get("sort")]
    ? searchParams.get("sort")
    : "featured";
  const page = Math.max(parseInt(searchParams.get("page"), 10) || 1, 1);

  // Fetch the current page from the backend (filtering, sorting and
  // pagination are all done by the server)
  useEffect(() => {
    let ignore = false;

    const fetchProducts = async () => {
      setLoading(true);

      const data = await getProducts({
        category,
        search,
        sort: SORT_OPTIONS[sortBy],
        page,
        limit: PAGE_SIZE,
      });

      if (ignore) return;

      setProducts(data.products);
      setPagination(data.pagination);
      setLoading(false);
    };

    fetchProducts();

    return () => {
      ignore = true;
    };
  }, [category, search, sortBy, page]);

  const updateParams = (changes) => {
    const next = new URLSearchParams(searchParams);

    Object.entries(changes).forEach(([key, value]) => {
      if (value === null || value === undefined || value === "") {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    });

    setSearchParams(next);
  };

  const handleSortChange = (value) => {
    updateParams({ sort: value === "featured" ? null : value, page: null });
  };

  const handlePageChange = (newPage) => {
    updateParams({ page: newPage === 1 ? null : newPage });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (loading) {
    return (
      <section className="mx-auto flex h-[60vh] max-w-7xl items-center justify-center px-4">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-[#0B57D0] border-t-transparent" />
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-10">
      {/* Header */}

      <div
        className="
          mb-8
          flex
          flex-col
          gap-4
          sm:flex-row
          sm:items-center
          sm:justify-between
        "
      >
        <div>
          <h1 className="text-3xl font-bold text-gray-900">
            {category ? categoryTitles[category] || category : "All Products"}
          </h1>

          <p className="mt-1 text-gray-500">
            {pagination.total} Products Found
            {search && (
              <span className="ml-2 font-medium text-[#0B57D0]">
                for "{search}"
              </span>
            )}
          </p>
        </div>

        {/* Sorting */}

        <select
          value={sortBy}
          onChange={(e) => handleSortChange(e.target.value)}
          className="
            cursor-pointer
            rounded-lg
            border
            border-gray-300
            bg-white
            px-4
            py-2.5
            pr-10
            text-sm
            font-medium
            text-gray-700
            shadow-sm
            outline-none
            transition-all
            duration-200
            hover:border-[#0B57D0]
            focus:border-[#0B57D0]
            focus:ring
            focus:ring-[#0B57D0]/20
          "
        >
          <option value="featured">Featured</option>
          <option value="low">Price: Low to High</option>
          <option value="high">Price: High to Low</option>
          <option value="rating">Highest Rated</option>
        </select>
      </div>

      {/* Products */}

      {products.length > 0 ? (
        <>
          <ProductGrid products={products} />

          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            onPageChange={handlePageChange}
          />
        </>
      ) : (
        <div
          className="
            flex
            h-72
            items-center
            justify-center
            rounded-xl
            border
            border-dashed
            border-gray-300
            bg-gray-50
          "
        >
          <div className="text-center">
            <h2 className="text-2xl font-bold">
              {categoryTitles[category] || "Products"}
            </h2>

            <p className="mt-3 text-gray-500">Products coming soon 🚀</p>

            <p className="mt-1 text-sm text-gray-400">
              Stay tuned for new arrivals.
            </p>
          </div>
        </div>
      )}
    </section>
  );
};

export default Products;
