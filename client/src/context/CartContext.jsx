import { createContext, useCallback, useContext, useEffect, useState } from "react";

import api from "@/services/api.service";
import {
  updateCartItem,
  removeCartItem,
  clearCart,
} from "@/services/cart.service";
import { useAuth } from "./AuthContext";

const CartContext = createContext();

export const CartProvider = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  const userId = user?._id;

  const [cartItems, setCartItems] = useState([]);

  // Fetch the user's cart from the backend
  const fetchCart = useCallback(async () => {
    try {
      const response = await api.get("/cart");

      // Convert backend cart structure into the structure
      // required by the frontend cart UI
      const items = response.data.data.items
        .filter((item) => item.product)
        .map((item) => ({
          id: item.product._id,
          cartItemId: item._id,
          title: item.product.name,
          price: item.product.finalPrice ?? item.product.price,
          image: item.product.images?.[0]?.url,
          quantity: item.quantity,
        }));

      setCartItems(items);
    } catch (error) {
      console.error("Fetch cart error:", error.response?.data || error);
    }
  }, []);

  // Load the cart whenever a (different) user is logged in. Guests have no
  // cart, so nothing is requested for them.
  useEffect(() => {
    const loadCart = async () => {
      await fetchCart();
    };

    if (isAuthenticated) {
      loadCart();
    }
  }, [isAuthenticated, userId, fetchCart]);

  // Add a product to the backend cart
  const addToCart = async (product, quantity = 1) => {
    try {
      const response = await api.post(`/cart/${product.id}`, {
        quantity,
      });

      // Refresh the cart after adding the product
      await fetchCart();
      return response.data;
    } catch (error) {
      console.error("Add to cart error:", error.response?.data || error);
      throw error;
    }
  };

  // Remove a product from the backend cart
  const removeFromCart = async (id) => {
    const response = await removeCartItem(id);

    if (response?.success) {
      await fetchCart();
    }
  };

  // Increase the quantity of a cart item
  const increaseQuantity = async (item) => {
    const response = await updateCartItem(item.id, item.quantity + 1);

    if (response?.success) {
      await fetchCart();
    }
  };

  // Decrease the quantity of a cart item (never below 1)
  const decreaseQuantity = async (item) => {
    if (item.quantity <= 1) return;

    const response = await updateCartItem(item.id, item.quantity - 1);

    if (response?.success) {
      await fetchCart();
    }
  };

  // Remove all products from the backend cart
  const clearCartItems = async () => {
    const response = await clearCart();

    if (response?.success) {
      await fetchCart();
    }
  };

  return (
    <CartContext.Provider
      value={{
        // A logged-out user never sees the previous user's cart
        cartItems: isAuthenticated ? cartItems : [],
        addToCart,
        removeFromCart,
        increaseQuantity,
        decreaseQuantity,
        clearCartItems,
        refreshCart: fetchCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useCart = () => useContext(CartContext);
