async confirmarReserva() {
  try {
    const res = await this.ordersService.createOrder(
      this.nombre,
      this.telefono,
      'en_local',
      this.carrito.map(p => ({ product_id: p.id, quantity: p.cantidad }))
    );

    // Mostrás el ticket (ej: res.ticket_code -> "#A-4821")
    console.log('Reserva creada:', res.ticket_code);
  } catch (err: any) {
    // Acá mostrás el toast de error (ej: "Stock insuficiente")
    console.error(err.message);
  }
}