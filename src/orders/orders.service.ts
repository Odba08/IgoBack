import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, IsNull, In } from 'typeorm';

import { CreateOrderDto } from './dto/create-order.dto';
import { Order } from './entities/order.entity';
import { OrderItem } from './entities/order-item.entity';
import { Product } from 'src/products/entities/product.entity';
import { Business } from 'src/bussines/entities/bussines.entity';
import { User } from 'src/users/entities/user.entity';

import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { UpdateOrderDto } from './dto/update-order.dto';
import { GetQuoteDto } from './dto/get-quote.dto';
import { OrderStatus } from './enums/order-status.enum';
import { NotificationsService } from 'src/notifications/notifications.service';
import { OrdersGateway } from 'src/websockets/orders.gateway';
import { SettingsService } from 'src/settings/settings.service';

@Injectable()
export class OrdersService {

  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,

    @InjectRepository(OrderItem)
    private readonly orderItemRepository: Repository<OrderItem>,

    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,

    @InjectRepository(Business)
    private readonly businessRepository: Repository<Business>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    private readonly dataSource: DataSource,
    private readonly httpService: HttpService, 
    private readonly notificationsService: NotificationsService,
    private readonly ordersGateway: OrdersGateway,
    private readonly settingsService: SettingsService,
  ) {}


  async create(createOrderDto: CreateOrderDto, user?: User) {
    // ⚡ 1. Extraemos las nuevas variables de recogida
    const {
      items,
      businessId,
      deliveryLat,
      deliveryLong,
      deliveryAddress,
      userIdTemp,
      pickupLat,
      pickupLong,
      category,
      shippingType,
      paymentRecipient,
      packageValue,
      packageSize,
      isInsured,
      paymentCaptureUrl,
      paymentReference,
      paymentMethod,
      stops,
    } = createOrderDto;

    const validStops = Array.isArray(stops)
      ? stops
          .filter(
            (s) =>
              s &&
              typeof Number(s.latitude) === 'number' &&
              !isNaN(Number(s.latitude)) &&
              typeof Number(s.longitude) === 'number' &&
              !isNaN(Number(s.longitude)),
          )
          .map((s) => ({
            latitude: Number(s.latitude),
            longitude: Number(s.longitude),
            address: s.address || 'Parada intermedia',
          }))
      : [];

    const isFavorOrTaxi = category === 'IgoFavor' || category === 'IgoTaxi' || !businessId || businessId === '00000000-0000-0000-0000-000000000000';

    let business = null;
    if (businessId && businessId !== '00000000-0000-0000-0000-000000000000') {
      business = await this.businessRepository.findOne({ where: { id: businessId } });
      if (!business && !isFavorOrTaxi) throw new NotFoundException(`Negocio ${businessId} no encontrado`);
      if (business && !isFavorOrTaxi && business.isOpen === false) {
        throw new BadRequestException(`La tienda "${business.name}" se encuentra cerrada en este momento.`);
      }
    }

    // ⚡ 2. DETERMINACIÓN DEL PUNTO A: Priorizamos el mapa del usuario sobre la base de datos
    const startLat = pickupLat ? pickupLat : (business ? business.latitude : null);
    const startLng = pickupLong ? pickupLong : (business ? business.longitude : null);

    if (startLat === null || startLng === null || startLat === undefined || startLng === undefined) {
      throw new BadRequestException('Se requiere un punto de origen válido para calcular la ruta.');
    }

    // 3. Calcular Ruta Real con las coordenadas definitivas (incluyendo paradas intermedias)
    const routeData = await this.calculateRouteData(
        startLat, startLng, 
        deliveryLat, deliveryLong,
        validStops
    );

    const deliveryFee = await this.calculateDeliveryFee(
      routeData.distance, 
      shippingType || 'Moto',
      category,
      packageValue,
      packageSize,
      isInsured,
      validStops.length
    );

    // ⚡ BIFURCACIÓN: Si no hay items (Favor/Taxi/Moto), se guarda la orden de manera simplificada
    if (!items || items.length === 0) {
      const defaultCategory = category || (shippingType === 'Carro' ? 'IgoTaxi' : (shippingType === 'Moto' ? 'IgoFavor' : 'IgoFavor'));
      const isDirectDriver = defaultCategory === 'IgoTaxi' || defaultCategory === 'IgoMoto' || paymentRecipient === 'Pago Conductor';
      const order = this.orderRepository.create({
          business,
          user: user || null,
          pickupLat: startLat,
          pickupLong: startLng,
          pickupAddress: createOrderDto.pickupAddress || 'Dirección de Recogida',
          deliveryAddress,
          deliveryLat,
          deliveryLong,
          stops: validStops,
          userIdTemp,
          items: [],
          totalItems: 0,
          deliveryFee: deliveryFee,
          totalAmount: deliveryFee,
          category: defaultCategory,
          shippingType: shippingType || (defaultCategory === 'IgoTaxi' ? 'Carro' : 'Moto'),
          paymentRecipient: paymentRecipient || (isDirectDriver ? 'Pago Conductor' : 'Pago IGO'),
          driverStage: 'TO_PICKUP',
          pickupCode: Math.floor(1000 + Math.random() * 9000).toString(),
          packageValue,
          packageSize,
          isInsured: isInsured || false,
          paymentCaptureUrl,
          paymentReference,
          paymentMethod: paymentMethod || (isDirectDriver ? 'PAGO_CONDUCTOR' : 'PAGO_MOVIL'),
      });

      await this.orderRepository.save(order);

      // Notificación Socket en tiempo real
      this.ordersGateway.notifyOrderCreated(order);

      if (user?.pushToken) {
        this.notificationsService.sendPushNotification({
          to: user.pushToken,
          title: '¡Recibimos tu pedido! 🛍️',
          body: `Tu orden #${String(order.orderNumber).padStart(4, '0')} ha sido recibida con éxito.`,
          data: { orderId: order.id, status: 'CREATED' },
        }).catch(() => null);
      }

      return { 
          id: order.id,
          orderId: String(order.orderNumber).padStart(4, '0'), 
          status: 'CREATED',
          totalToPay: order.totalAmount,
          distance: `${routeData.distance.toFixed(2)} km`,
          routePolyline: routeData.points, 
          businessLocation: { 
              latitude: startLat, 
              longitude: startLng 
          },
          message: 'Orden creada exitosamente.' 
      };
    }

    let totalItemsPrice = 0;
    const orderItems: OrderItem[] = [];

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
        for (const itemDto of items) {
            const product = await this.productRepository.findOne({ where: { id: itemDto.productId } });
            
            if (!product) throw new NotFoundException(`Producto ${itemDto.productId} no existe`);
            if (product.stock < itemDto.quantity) throw new BadRequestException(`Stock insuficiente para ${product.title}`);

            const orderItem = this.orderItemRepository.create({
                quantity: itemDto.quantity,
                price: itemDto.finalUnitPrice,
                selectedOptionsText: itemDto.selectedOptionsText || 'Sin adicionales',
                product: product
            });
            orderItems.push(orderItem);

            totalItemsPrice += (orderItem.price * itemDto.quantity);

            product.stock -= itemDto.quantity;
            await queryRunner.manager.save(product);
        }

        // Autodetectar la categoría de pedido a partir del negocio (SIEMPRE se sobreescribe desde el negocio para evitar que los usuarios la falseen)
        let finalCategory = 'Compras';
        if (business && business.category) {
          const catName = business.category.name.toLowerCase();
          if (catName.includes('comida') || catName.includes('hamburguesa') || catName.includes('restaurante') || catName.includes('pizza') || catName.includes('sushi') || catName.includes('cafe')) {
            finalCategory = 'Comida';
          } else if (catName.includes('farmacia') || catName.includes('salud') || catName.includes('medica')) {
            finalCategory = 'Salud';
          } else if (catName.includes('supermercado') || catName.includes('mercado') || catName.includes('bodega')) {
            finalCategory = 'Mercado';
          } else if (catName.includes('envio') || catName.includes('delivery') || catName.includes('mensajeria')) {
            finalCategory = 'Envíos';
          }
        } else {
          finalCategory = category || 'Compras';
        }

        let finalDeliveryFee = deliveryFee;
        if (business && business.freeDeliveryAbove && business.freeDeliveryAbove > 0 && totalItemsPrice >= business.freeDeliveryAbove) {
          finalDeliveryFee = 0;
        }

        const order = this.orderRepository.create({
            business,
            user: user || null,
            pickupLat: startLat,
            pickupLong: startLng,
            pickupAddress: createOrderDto.pickupAddress || (business ? business.name : 'Dirección de Recogida'),
            deliveryAddress,
            deliveryLat,
            deliveryLong,
            stops: validStops,
            userIdTemp,
            items: orderItems,
            totalItems: totalItemsPrice,
            deliveryFee: finalDeliveryFee,
            totalAmount: totalItemsPrice + finalDeliveryFee,
            category: finalCategory,
            shippingType: shippingType || 'Moto',
            paymentRecipient: paymentRecipient || (business ? 'Pago Negocio' : 'Pago IGO'),
            pickupCode: Math.floor(1000 + Math.random() * 9000).toString(),
            packageValue,
            packageSize,
            isInsured: isInsured || false,
            paymentCaptureUrl,
            paymentReference,
            paymentMethod: paymentMethod || 'PAGO_MOVIL',
        });

        await queryRunner.manager.save(order);
        await queryRunner.commitTransaction();

        // Cargar orden completa con relaciones para socket y notificaciones
        const fullOrder = await this.orderRepository.findOne({
          where: { id: order.id },
          relations: ['items', 'business', 'user', 'deliveryUser'],
        });
        const orderToEmit = fullOrder || order;

        // Notificación Socket en tiempo real
        this.ordersGateway.notifyOrderCreated(orderToEmit);

        if (user?.pushToken) {
          this.notificationsService.sendPushNotification({
            to: user.pushToken,
            title: '¡Recibimos tu pedido! 🛍️',
            body: `Tu orden #${String(order.orderNumber).padStart(4, '0')} por $${order.totalAmount.toFixed(2)} ha sido creada con éxito.`,
            data: { orderId: order.id, status: 'CREATED' },
          }).catch(() => null);
        }

        // Notificar al dueño del negocio por Push Notification
        if (business && business.ownerId) {
          this.userRepository.findOne({ where: { id: business.ownerId } }).then((owner) => {
            if (owner?.pushToken) {
              this.notificationsService.sendPushNotification({
                to: owner.pushToken,
                title: '¡Nuevo Pedido Recibido! 🛍️',
                body: `Has recibido la orden #${String(order.orderNumber).padStart(4, '0')} por $${order.totalAmount.toFixed(2)}.`,
                data: { orderId: order.id, status: 'PENDING', type: 'BUSINESS_ORDER', businessId: business.id },
              }).catch(() => null);
            }
          }).catch(() => null);
        }

       return { 
            id: order.id,
          orderId: String(order.orderNumber).padStart(4, '0'), 
            status: 'CREATED',
            totalToPay: order.totalAmount,
            distance: `${routeData.distance.toFixed(2)} km`,
            routePolyline: routeData.points, 
            businessLocation: { 
                latitude: startLat, 
                longitude: startLng 
            },
            message: 'Orden creada exitosamente.' 
        };

    } catch (error) {
        await queryRunner.rollbackTransaction();
        throw error;
    } finally {
        await queryRunner.release();
    }
  }

  // Coloca esta función dentro de la clase OrdersService (por ejemplo, arriba del método create)

  async getRouteQuote(getQuoteDto: GetQuoteDto) {
    const { businessId, pickupLat, pickupLong, deliveryLat, deliveryLong, shippingType, category, packageValue, packageSize, isInsured, stops } = getQuoteDto;

    const validStops = Array.isArray(stops)
      ? stops
          .filter(
            (s) =>
              s &&
              typeof Number(s.latitude) === 'number' &&
              !isNaN(Number(s.latitude)) &&
              typeof Number(s.longitude) === 'number' &&
              !isNaN(Number(s.longitude)),
          )
          .map((s) => ({
            latitude: Number(s.latitude),
            longitude: Number(s.longitude),
            address: s.address || 'Parada intermedia',
          }))
      : [];

    let startLat = pickupLat;
    let startLng = pickupLong;
    let business = null;

    // ⚡ BIFURCACIÓN LÓGICA: Si NO es un cálculo libre, validamos contra la Base de Datos
    if (businessId && businessId !== '00000000-0000-0000-0000-000000000000') {
      business = await this.businessRepository.findOne({ where: { id: businessId } });
      if (!business) throw new NotFoundException(`Negocio ${businessId} no encontrado`);
      
      // Si no enviaron coordenadas desde el mapa, usamos las del local
      if (!startLat) startLat = business.latitude;
      if (!startLng) startLng = business.longitude;
    }

    // 🛡️ BARRERA DE SEGURIDAD: Garantizar que tenemos un Punto A para el cálculo
    if (!startLat || !startLng) {
      throw new BadRequestException('Se requiere un punto de origen válido para calcular la ruta.');
    }

    // 3. Consultar la geometría de calles a OSRM (incluyendo paradas intermedias)
    const routeData = await this.calculateRouteData(
      startLat, startLng,
      deliveryLat, deliveryLong,
      validStops
    );

    // 4. Calcular tarifa vial aplicando reglas financieras
    let deliveryFee = await this.calculateDeliveryFee(
      routeData.distance, 
      shippingType || 'Moto',
      category,
      packageValue,
      packageSize,
      isInsured,
      validStops.length
    );

    let isFreeDelivery = false;
    if (business && business.freeDeliveryAbove && business.freeDeliveryAbove > 0 && getQuoteDto.subtotal && getQuoteDto.subtotal >= business.freeDeliveryAbove) {
      deliveryFee = 0;
      isFreeDelivery = true;
    }

    // 5. Retornar payload puro de telemetría (Cero inserciones en Base de Datos)
    return {
      status: 'QUOTE_GENERATED',
      distance: `${routeData.distance.toFixed(2)} km`,
      deliveryFee: deliveryFee,
      stopsCount: validStops.length,
      isFreeDelivery,
      freeDeliveryAbove: business?.freeDeliveryAbove || 0,
      routePolyline: routeData.points, 
      businessLocation: {
        latitude: startLat,
        longitude: startLng
      }
    };
  }

  // --- MOTOR DE RUTAS (OSRM con Geometría y Múltiples Paradas) ---

  private async calculateRouteData(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
    stops: Array<{ latitude: number; longitude: number }> = [],
  ) {
    const waypoints = [
      { latitude: Number(lat1), longitude: Number(lon1) },
      ...stops.map((s) => ({ latitude: Number(s.latitude), longitude: Number(s.longitude) })),
      { latitude: Number(lat2), longitude: Number(lon2) },
    ];

    try {
      const coordsQuery = waypoints.map((p) => `${p.longitude},${p.latitude}`).join(';');
      const url = `https://router.project-osrm.org/route/v1/driving/${coordsQuery}?overview=full&geometries=geojson`;

      const { data } = await firstValueFrom(this.httpService.get(url, { timeout: 5000 }));

      if (!data.routes || data.routes.length === 0) {
        throw new Error('Ruta no encontrada');
      }

      const route = data.routes[0];
      
      // Mapeamos las coordenadas de OSRM [long, lat] al formato de Google Maps {latitude, longitude}
      const points = route.geometry.coordinates.map((coord: number[]) => ({
        latitude: coord[1],
        longitude: coord[0]
      }));

      return {
        distance: parseFloat((route.distance / 1000).toFixed(2)),
        points: points
      };

    } catch (error) {
      // Respaldo matemático sumando cada tramo (A -> Parada 1 -> Parada 2 -> B)
      let totalFallbackDist = 0;
      for (let i = 0; i < waypoints.length - 1; i++) {
        totalFallbackDist += this.calculateHaversine(
          waypoints[i].latitude,
          waypoints[i].longitude,
          waypoints[i + 1].latitude,
          waypoints[i + 1].longitude,
        );
      }
      return {
        distance: parseFloat((totalFallbackDist * 1.2).toFixed(2)), // +20% compensación
        points: waypoints,
      };
    }
  }

  private calculateHaversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371;
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a = 
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  private async calculateDeliveryFee(
    distanceKm: number, 
    shippingType: string = 'Moto',
    category?: string,
    packageValue?: number,
    packageSize?: string,
    isInsured: boolean = false,
    extraStopsCount: number = 0
  ): Promise<number> {
    const isFavor = category === 'IgoFavor';
    const isTaxi = category === 'IgoTaxi' || category === 'Taxi';

    let baseFee = 3.00;
    let pricePerKm = 1.00;
    const freeKmLimit = 3;

    if (isTaxi) {
      baseFee = await this.settingsService.getNumericSetting('FEE_BASE_TAXI', 5.00);
      pricePerKm = await this.settingsService.getNumericSetting('FEE_KM_TAXI', 1.50);
    } else if (isFavor) {
      baseFee = await this.settingsService.getNumericSetting('FEE_BASE_FAVOR', 3.00);
      pricePerKm = await this.settingsService.getNumericSetting('FEE_KM_FAVOR', 1.00);
    } else {
      baseFee = await this.settingsService.getNumericSetting('FEE_BASE_DELIVERY', 3.00);
      pricePerKm = await this.settingsService.getNumericSetting('FEE_KM_DELIVERY', 1.00);
    }

    let fee = baseFee;
    if (distanceKm > freeKmLimit) {
      fee += (distanceKm - freeKmLimit) * pricePerKm;
    }

    if (extraStopsCount > 0) {
      const stopFee = await this.settingsService.getNumericSetting('FEE_EXTRA_STOP', 1.00);
      fee += extraStopsCount * stopFee;
    }

    // Recargo nocturno configurable
    const nightStartStr = await this.settingsService.getSettingValue('NIGHT_SHIFT_START', '22:00');
    const nightEndStr = await this.settingsService.getSettingValue('NIGHT_SHIFT_END', '06:00');
    const nightSurcharge = await this.settingsService.getNumericSetting('NIGHT_SHIFT_SURCHARGE', 1.5);

    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    
    const [startH, startM] = (nightStartStr || '22:00').split(':').map(Number);
    const [endH, endM] = (nightEndStr || '06:00').split(':').map(Number);
    const startMinutes = (startH || 22) * 60 + (startM || 0);
    const endMinutes = (endH || 6) * 60 + (endM || 0);

    let isNight = false;
    if (startMinutes > endMinutes) {
      isNight = currentMinutes >= startMinutes || currentMinutes < endMinutes;
    } else {
      isNight = currentMinutes >= startMinutes && currentMinutes < endMinutes;
    }

    if (isNight && nightSurcharge > 0) {
      fee *= nightSurcharge;
    }

    // Recargo por tipo de envío
    if (shippingType === 'Carro') {
      fee += 3.00;
    } else if (shippingType === 'Pickup') {
      fee += 7.00;
    }

    // Recargos específicos de IgoFavor
    if (isFavor) {
      if (packageSize === 'mediano') {
        fee += 2.00;
      } else if (packageSize === 'grande') {
        fee += 5.00;
      }
      
      if (packageValue && packageValue >= 100) {
        fee += packageValue * 0.05;
      }

      if (isInsured && packageValue) {
        fee += packageValue * 0.02;
      }
    }

    return parseFloat(fee.toFixed(2));
  }

  getActiveDrivers() {
    return this.ordersGateway.getActiveDriversList();
  }

  // --- MÉTODOS ESTÁNDAR ---

  findAll() {
    return this.orderRepository.find({ 
        order: { createdAt: 'DESC' },
        relations: ['items', 'business', 'user', 'deliveryUser']
    });
  }

  async findByBusiness(businessId: string) {
    return this.orderRepository.find({
      where: { business: { id: businessId } },
      order: { createdAt: 'DESC' },
      relations: ['items', 'business', 'user', 'deliveryUser'],
    });
  }

  // --- CONCILIACIÓN Y BALANCE FINANCIERO DEL COMERCIO (Idéntico al Panel Admin) ---
  async getBusinessSettlement(businessId: string, startDate?: string, endDate?: string) {
    const business = await this.businessRepository.findOne({ where: { id: businessId } });
    if (!business) {
      throw new NotFoundException(`Comercio con ID ${businessId} no encontrado`);
    }

    const allOrders = await this.orderRepository.find({
      where: { business: { id: businessId } },
      order: { createdAt: 'DESC' },
      relations: ['items', 'business', 'user', 'deliveryUser'],
    });

    // Filtramos órdenes pagadas o entregadas (excluyendo canceladas)
    let filtered = allOrders.filter(
      (o) => o.status !== OrderStatus.CANCELLED && (o.isPaid || o.status === OrderStatus.DELIVERED)
    );

    if (startDate) {
      const start = new Date(startDate);
      if (!isNaN(start.getTime())) {
        filtered = filtered.filter((o) => new Date(o.createdAt) >= start);
      }
    }
    if (endDate) {
      const end = new Date(endDate);
      if (!isNaN(end.getTime())) {
        end.setHours(23, 59, 59, 999);
        filtered = filtered.filter((o) => new Date(o.createdAt) <= end);
      }
    }

    const totalPaidOrders = filtered.length;
    const itemsSubtotal = filtered.reduce((sum, o) => sum + (o.totalItems || 0), 0);
    const deliverySubtotal = filtered.reduce((sum, o) => sum + (o.deliveryFee || 0), 0);
    const totalAmountSum = filtered.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    // Agrupación por canal de recaudación (paymentRecipient)
    // En el modelo de IgoStore, el cliente paga el total (productos + delivery) directamente
    // a la cuenta bancaria / Pago Móvil del comercio ('Pago Negocio').
    // Por ende, el comercio recauda el total en su cuenta y adeuda a IGO:
    // 1. La tarifa de delivery (para pagar al repartidor de IGO).
    // 2. La comisión porcentual sobre el subtotal de productos.
    const bizOrders = filtered.filter((o) => o.paymentRecipient !== 'Pago IGO');
    const iGoOrders = filtered.filter((o) => o.paymentRecipient === 'Pago IGO');

    const iGoTotal = iGoOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const bizTotal = bizOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    // Porcentaje de comisión asignado a este comercio (por defecto 10%)
    const commissionRate = business.commissionPercentage ?? 10;
    const commissionAmount = itemsSubtotal * (commissionRate / 100);

    // Cálculos de liquidación:
    const igoOwesBizProducts = iGoOrders.reduce((sum, o) => sum + (o.totalItems || 0), 0);
    const bizOwesIgoDelivery = bizOrders.reduce((sum, o) => sum + (o.deliveryFee || 0), 0);

    // Deuda que el negocio debe transferir a IGO (Delivery + Comisión)
    const totalBizDebt = bizOwesIgoDelivery + commissionAmount;
    // Ganancia neta que le queda al negocio por venta de productos tras pagar comisión
    const bizNetEarnings = itemsSubtotal - commissionAmount;

    // Balance neto: saldo a favor de IGO frente al negocio
    // Si netOwed < 0: El negocio debe a IGO la diferencia
    // Si netOwed > 0: IGO debe al negocio la diferencia (solo si IGO recaudó en 'Pago IGO' más de lo adeudado)
    const netOwed = igoOwesBizProducts - totalBizDebt;

    // Ajustes bancarios oficiales de IGO y tasa BCV
    const settings = await this.settingsService.getAllSettings();
    const bcvRate = parseFloat(settings.BCV_RATE || '75.54');
    const amountDueUSD = Math.abs(netOwed);
    const amountDueBs = amountDueUSD * bcvRate;
    const status = netOwed < 0 ? 'BIZ_OWES_IGO' : netOwed > 0 ? 'IGO_OWES_BIZ' : 'BALANCED';

    return {
      business: {
        id: business.id,
        name: business.name,
        legalName: business.legalName || business.name,
        rif: business.rif || 'N/A',
        commissionPercentage: commissionRate,
      },
      period: {
        startDate: startDate || null,
        endDate: endDate || null,
      },
      summary: {
        totalPaidOrders,
        itemsSubtotal: parseFloat(itemsSubtotal.toFixed(2)),
        deliverySubtotal: parseFloat(deliverySubtotal.toFixed(2)),
        totalAmountSum: parseFloat(totalAmountSum.toFixed(2)),
        totalCollectedByBiz: parseFloat(bizTotal.toFixed(2)),
        iGoTotal: parseFloat(iGoTotal.toFixed(2)),
        bizTotal: parseFloat(bizTotal.toFixed(2)),
        commissionPercentage: commissionRate,
        commissionAmount: parseFloat(commissionAmount.toFixed(2)),
        igoOwesBizProducts: parseFloat(igoOwesBizProducts.toFixed(2)),
        bizOwesIgoDelivery: parseFloat(bizOwesIgoDelivery.toFixed(2)),
        totalBizDebt: parseFloat(totalBizDebt.toFixed(2)),
        bizNetEarnings: parseFloat(bizNetEarnings.toFixed(2)),
        netOwed: parseFloat(netOwed.toFixed(2)),
        status,
        amountDueUSD: parseFloat(amountDueUSD.toFixed(2)),
        amountDueBs: parseFloat(amountDueBs.toFixed(2)),
      },
      paymentInfo: {
        bank: settings.IGO_PAGO_MOVIL_BANK || '0102 - Banco de Venezuela',
        phone: settings.IGO_PAGO_MOVIL_PHONE || '0412-1234567',
        id: settings.IGO_PAGO_MOVIL_ID || 'V-12345678',
        name: settings.IGO_PAGO_MOVIL_NAME || 'IGO Delivery C.A.',
        bcvRate,
      },
      orders: filtered.map((o) => {
        const orderItems = parseFloat((o.totalItems || 0).toFixed(2));
        const orderDelivery = parseFloat((o.deliveryFee || 0).toFixed(2));
        const orderCommission = parseFloat((orderItems * (commissionRate / 100)).toFixed(2));
        const orderDebt = parseFloat((orderDelivery + orderCommission).toFixed(2));

        return {
          id: o.id,
          orderNumber: o.orderNumber,
          createdAt: o.createdAt,
          status: o.status,
          isPaid: o.isPaid,
          paymentRecipient: o.paymentRecipient || 'Pago Negocio',
          paymentMethod: o.paymentMethod || 'PAGO_MOVIL',
          totalItems: orderItems,
          deliveryFee: orderDelivery,
          totalAmount: parseFloat((o.totalAmount || 0).toFixed(2)),
          commissionAmount: orderCommission,
          orderDebtToIgo: orderDebt,
          customerName: o.user ? (o.user.fullName || 'Cliente') : (o.userIdTemp || 'Cliente'),
          customerPhone: o.user?.phoneNumber || null,
        };
      }),
    };
  }

  async findPendingDeliveries(user?: User) {
    const isWorker = user && (user.roles.includes('empleado') || user.roles.includes('worker'));
    const vehicle = user?.vehicle || 'Moto';

    const qb = this.orderRepository.createQueryBuilder('order')
      .leftJoinAndSelect('order.business', 'business')
      .leftJoinAndSelect('order.user', 'user')
      .leftJoinAndSelect('order.items', 'items')
      .where('order.deliveryUserId IS NULL')
      .andWhere('order.status NOT IN (:...excludedStatuses)', { excludedStatuses: [OrderStatus.DELIVERED, OrderStatus.CANCELLED] });

    if (isWorker) {
      if (vehicle === 'Carro') {
        qb.andWhere('order.shippingType = :shippingType', { shippingType: 'Carro' });
      } else if (vehicle === 'Pickups' || vehicle === 'Pickup') {
        qb.andWhere('order.shippingType IN (:...shippingTypes)', { shippingTypes: ['Pickup', 'Carro'] });
      } else {
        qb.andWhere("(order.shippingType = 'Moto' OR order.shippingType = 'Motorizado' OR order.shippingType IS NULL)");
        qb.andWhere("order.category != 'IgoTaxi'");
      }
    }

    // Regla de Despacho Inmediato:
    // Los pedidos de tienda normales requieren isPaid = true.
    // Los servicios punto a punto / traslados (IgoFavor, IgoTaxi, IgoMoto) o cualquier pedido con pago al conductor
    // están DISPONIBLES INMEDIATAMENTE para el chofer sin requerir confirmación previa de pago en panel admin.
    qb.andWhere(
      '(order.isPaid = true OR order.category IN (:...directCategories) OR order.paymentRecipient IN (:...directRecipients) OR order.paymentMethod IN (:...directMethods))',
      {
        directCategories: ['IgoFavor', 'IgoTaxi', 'IgoMoto', 'Favor', 'Taxi', 'Moto', 'Envíos'],
        directRecipients: ['Pago Conductor', 'DIRECT_DRIVER'],
        directMethods: ['PAGO_CONDUCTOR', 'EFECTIVO']
      }
    );

    qb.orderBy('order.createdAt', 'DESC');

    return await qb.getMany();
  }

  async findMyOrders(user?: User, orderIdsStr?: string, userIdTemp?: string) {
    const whereConditions: any[] = [];

    if (user && user.id) {
      whereConditions.push({ user: { id: user.id } });
    }

    if (orderIdsStr) {
      const ids = orderIdsStr.split(',').map(id => id.trim()).filter(id => id.length > 0);
      if (ids.length > 0) {
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const uuidIds = ids.filter(id => uuidRegex.test(id));
        const numericIds = ids.filter(id => /^\d+$/.test(id)).map(id => parseInt(id, 10));
        if (uuidIds.length > 0) {
          whereConditions.push({ id: In(uuidIds) });
        }
        if (numericIds.length > 0) {
          whereConditions.push({ orderNumber: In(numericIds) });
        }
      }
    }

    if (userIdTemp && userIdTemp.trim()) {
      whereConditions.push({ userIdTemp: userIdTemp.trim() });
    }

    if (whereConditions.length === 0) {
      return [];
    }

    return this.orderRepository.find({
      where: whereConditions,
      order: { createdAt: 'DESC' },
      relations: ['items', 'business', 'deliveryUser', 'user']
    });
  }

  async update(id: string, updateOrderDto: UpdateOrderDto) { 
    const order = await this.orderRepository.findOne({ 
      where: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
        ? { id }
        : /^\d+$/.test(id)
        ? { orderNumber: parseInt(id, 10) }
        : { id: '00000000-0000-0000-0000-000000000000' },
      relations: ['items', 'business', 'user', 'deliveryUser'] 
    });
    if (!order) throw new NotFoundException(`Orden ${id} no encontrada`);
    
    const prevStatus = order.status;
    const prevStage = order.driverStage;

    if (updateOrderDto.status) {
      // Regla de Oro: Evitar revertir un pedido completado (DELIVERED/CANCELLED) a estados anteriores por sobreescritura concurrente
      if ((prevStatus === OrderStatus.DELIVERED || prevStatus === OrderStatus.CANCELLED) && 
          updateOrderDto.status !== prevStatus) {
         console.warn(`[Defensive Guard] Intento de revertir orden de ${prevStatus} a ${updateOrderDto.status} ignorado.`);
      } else {
        order.status = updateOrderDto.status;
        
        // Si el comercio acepta el pedido (pasa a PREPARING)
        if (updateOrderDto.status === OrderStatus.PREPARING && !order.acceptedAt) {
          order.acceptedAt = new Date();
        }

        // Si cambia de READY / PENDING / PAID a ON_WAY, setear acceptedAt si aún no lo tenía
        if (updateOrderDto.status === OrderStatus.ON_WAY && prevStatus !== OrderStatus.ON_WAY) {
          if (!order.acceptedAt) order.acceptedAt = new Date();
        }
        
        // Si cambia a DELIVERED, setear completedAt
        if (updateOrderDto.status === OrderStatus.DELIVERED && prevStatus !== OrderStatus.DELIVERED) {
          order.completedAt = new Date();
        }
      }
    }

    if (updateOrderDto.isPaid !== undefined) order.isPaid = updateOrderDto.isPaid;
    if (updateOrderDto.category) order.category = updateOrderDto.category;
    if (updateOrderDto.shippingType) order.shippingType = updateOrderDto.shippingType;
    if (updateOrderDto.paymentRecipient) order.paymentRecipient = updateOrderDto.paymentRecipient;
    if (updateOrderDto.deliveryAddress) order.deliveryAddress = updateOrderDto.deliveryAddress;
    if (updateOrderDto.deliveryLat !== undefined) order.deliveryLat = updateOrderDto.deliveryLat;
    if (updateOrderDto.deliveryLong !== undefined) order.deliveryLong = updateOrderDto.deliveryLong;
    if (updateOrderDto.totalItems !== undefined) order.totalItems = updateOrderDto.totalItems;
    if (updateOrderDto.deliveryFee !== undefined) order.deliveryFee = updateOrderDto.deliveryFee;
    if (updateOrderDto.totalAmount !== undefined) order.totalAmount = updateOrderDto.totalAmount;
    if (updateOrderDto.photoUrl !== undefined) order.photoUrl = updateOrderDto.photoUrl;
    if (updateOrderDto.paymentCaptureUrl !== undefined) order.paymentCaptureUrl = updateOrderDto.paymentCaptureUrl;
    if (updateOrderDto.packageValue !== undefined) order.packageValue = updateOrderDto.packageValue;
    if (updateOrderDto.packageSize !== undefined) order.packageSize = updateOrderDto.packageSize;
    if (updateOrderDto.isInsured !== undefined) order.isInsured = updateOrderDto.isInsured;
    
    if (updateOrderDto.deliveryUserId !== undefined) {
      if (updateOrderDto.deliveryUserId === null || updateOrderDto.deliveryUserId === '') {
        order.deliveryUser = null;
      } else {
        const user = await this.userRepository.findOne({ where: { id: updateOrderDto.deliveryUserId } });
        if (!user) throw new NotFoundException(`Usuario motorizado ${updateOrderDto.deliveryUserId} no encontrado`);
        
        // Si el pedido se le asigna a un motorizado y no estaba en ON_WAY, se cambia a ON_WAY y se registra acceptedAt
        if (order.status !== OrderStatus.ON_WAY && order.status !== OrderStatus.DELIVERED && order.status !== OrderStatus.CANCELLED) {
          order.status = OrderStatus.ON_WAY;
          order.acceptedAt = new Date();
        }

        // Validar compatibilidad de vehículo
        const isDriver = user.roles.includes('empleado') || user.roles.includes('worker');
        if (isDriver) {
          const driverVehicle = user.vehicle || 'Moto';
          const orderShipping = order.shippingType || 'Moto';
          
          if (orderShipping === 'Carro' && !['Carro', 'Pickups'].includes(driverVehicle)) {
            throw new BadRequestException(`Este pedido requiere Carro o Pickup. Tu vehículo actual es ${driverVehicle}.`);
          }
          if (orderShipping === 'Pickup' && driverVehicle !== 'Pickups') {
            throw new BadRequestException(`Este pedido requiere un vehículo tipo Pickup. Tu vehículo actual es ${driverVehicle}.`);
          }
        }
        order.deliveryUser = user;
      }
    }
    
    if (updateOrderDto.paymentReference !== undefined) order.paymentReference = updateOrderDto.paymentReference;
    if (updateOrderDto.paymentMethod !== undefined) order.paymentMethod = updateOrderDto.paymentMethod;
    if (updateOrderDto.verifiedAt !== undefined) order.verifiedAt = updateOrderDto.verifiedAt;
    if (updateOrderDto.supportTicketStatus !== undefined) order.supportTicketStatus = updateOrderDto.supportTicketStatus;
    if (updateOrderDto.supportTicketReason !== undefined) order.supportTicketReason = updateOrderDto.supportTicketReason;
    if (updateOrderDto.supportTicketComment !== undefined) order.supportTicketComment = updateOrderDto.supportTicketComment;
    
    if (updateOrderDto.driverStage !== undefined) {
      order.driverStage = updateOrderDto.driverStage;
    }

    const savedOrder = await this.orderRepository.save(order);

    const fullOrder = await this.orderRepository.findOne({
      where: { id: savedOrder.id },
      relations: ['items', 'business', 'user', 'deliveryUser'],
    });
    const orderToEmit = fullOrder || savedOrder;

    // Notificación Socket en tiempo real
    this.ordersGateway.notifyOrderUpdated(orderToEmit);

    // Disparar Notificación Push al cliente según cambio de etapa o estado
    if (order.user?.pushToken) {
      if (updateOrderDto.driverStage && updateOrderDto.driverStage !== prevStage) {
        if (updateOrderDto.driverStage === 'ARRIVED_PICKUP') {
          this.notificationsService.sendPushNotification({
            to: order.user.pushToken,
            title: '📍 ¡Repartidor en el local!',
            body: `El repartidor ha llegado a retirar tu pedido #${String(order.orderNumber).padStart(4, '0')}.`,
            data: { orderId: order.id, driverStage: 'ARRIVED_PICKUP' },
          }).catch(() => null);
        } else if (updateOrderDto.driverStage === 'ON_THE_WAY') {
          this.notificationsService.sendPushNotification({
            to: order.user.pushToken,
            title: '🛵 ¡Tu pedido va en camino!',
            body: `El repartidor ya recogió tu pedido #${String(order.orderNumber).padStart(4, '0')} y va hacia tu dirección.`,
            data: { orderId: order.id, driverStage: 'ON_THE_WAY' },
          }).catch(() => null);
        } else if (updateOrderDto.driverStage === 'ARRIVED_DESTINATION') {
          this.notificationsService.sendPushNotification({
            to: order.user.pushToken,
            title: '📍 ¡Tu repartidor llegó!',
            body: `El repartidor está afuera de tu ubicación con el pedido #${String(order.orderNumber).padStart(4, '0')}.`,
            data: { orderId: order.id, driverStage: 'ARRIVED_DESTINATION' },
          }).catch(() => null);
        }
      } else if (updateOrderDto.status && updateOrderDto.status !== prevStatus) {
        this.notificationsService.notifyOrderStatusUpdate(
          order.user.pushToken,
          order.id,
          order.status,
        ).catch(() => null);
      }
    }

    return savedOrder;
  }

  // --- ASIGNACIÓN RÁPIDA DE REPARTIDOR (DESDE PANEL ADMIN) ---
  async assignDriver(id: string, deliveryUserId: string | null) {
    const order = await this.orderRepository.findOne({
      where: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
        ? { id }
        : /^\d+$/.test(id)
        ? { orderNumber: parseInt(id, 10) }
        : { id: '00000000-0000-0000-0000-000000000000' },
      relations: ['items', 'business', 'user', 'deliveryUser'],
    });
    if (!order) throw new NotFoundException(`Orden ${id} no encontrada`);

    if (!deliveryUserId) {
      order.deliveryUser = null;
    } else {
      const driver = await this.userRepository.findOne({ where: { id: deliveryUserId } });
      if (!driver) throw new NotFoundException(`Repartidor ${deliveryUserId} no encontrado`);
      order.deliveryUser = driver;

      // Si no estaba en camino o entregada, pasar a ON_WAY
      if (order.status !== OrderStatus.DELIVERED && order.status !== OrderStatus.CANCELLED) {
        order.status = OrderStatus.ON_WAY;
        order.acceptedAt = new Date();
      }

      // Notificar al repartidor asignado vía WebSocket
      this.ordersGateway.notifyDriverAssigned(order, driver.id);
    }

    const savedOrder = await this.orderRepository.save(order);
    this.ordersGateway.notifyOrderUpdated(savedOrder);

    if (order.user?.pushToken && order.deliveryUser) {
      this.notificationsService.sendPushNotification({
        to: order.user.pushToken,
        title: '¡Repartidor asignado! 🛵',
        body: `${order.deliveryUser.fullName || 'Un repartidor'} va en camino con tu pedido #${String(order.orderNumber).padStart(4, '0')}.`,
        data: { orderId: order.id, status: order.status },
      }).catch(() => null);
    }

    return savedOrder;
  }

  // --- VERIFICACIÓN DE PAGO POR EL ADMIN ---
  async verifyPayment(id: string, isPaid: boolean) {
    const order = await this.orderRepository.findOne({
      where: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
        ? { id }
        : /^\d+$/.test(id)
        ? { orderNumber: parseInt(id, 10) }
        : { id: '00000000-0000-0000-0000-000000000000' },
      relations: ['items', 'business', 'user', 'deliveryUser'],
    });
    if (!order) throw new NotFoundException(`Orden ${id} no encontrada`);

    order.isPaid = isPaid;
    if (isPaid) {
      order.status = OrderStatus.PAID;
      order.verifiedAt = new Date();

      if (order.user?.pushToken) {
        this.notificationsService.sendPushNotification({
          to: order.user.pushToken,
          title: '¡Pago Confirmado! 🎉',
          body: `Tu pago para la orden #${String(order.orderNumber).padStart(4, '0')} ha sido verificado con éxito.`,
          data: { orderId: order.id, status: 'PAID' },
        }).catch(() => null);
      }

      // Notificar al dueño del negocio por Push Notification
      if (order.business?.ownerId) {
        this.userRepository.findOne({ where: { id: order.business.ownerId } }).then((owner) => {
          if (owner?.pushToken) {
            this.notificationsService.sendPushNotification({
              to: owner.pushToken,
              title: '¡Pago Confirmado! 🎉',
              body: `La orden #${String(order.orderNumber).padStart(4, '0')} ($${order.totalAmount.toFixed(2)}) para tu tienda ${order.business?.name || ''} ha sido pagada. ¡Ya puedes aceptarla y prepararla!`,
              data: { orderId: order.id, status: 'PAID', type: 'BUSINESS_ORDER', businessId: order.business?.id },
            }).catch(() => null);
          }
        }).catch(() => null);
      }
    }

    const savedOrder = await this.orderRepository.save(order);

    const fullOrder = await this.orderRepository.findOne({
      where: { id: savedOrder.id },
      relations: ['items', 'business', 'user', 'deliveryUser'],
    });
    const orderToEmit = fullOrder || savedOrder;

    if (isPaid) {
      this.ordersGateway.notifyPaymentVerified(orderToEmit);
    }
    this.ordersGateway.notifyOrderUpdated(orderToEmit);
    return orderToEmit;
  }

  // --- REPORTE DE DEUDAS Y COMISIONES POR COMERCIO ---
  async getBusinessDebtsReport() {
    const businesses = await this.businessRepository.find({
      relations: ['orders'],
    });

    return businesses.map((b) => {
      const deliveredOrders = (b.orders || []).filter(
        (o) => o.status === OrderStatus.DELIVERED || o.isPaid
      );

      const totalSales = deliveredOrders.reduce((sum, o) => sum + (o.totalItems || 0), 0);
      const commissionRate = b.commissionPercentage || 10;
      const commissionDue = (totalSales * commissionRate) / 100;

      // Calcular fecha del pedido más antiguo pendiente de liquidación
      const oldestPendingDate = deliveredOrders.length > 0 ? deliveredOrders[deliveredOrders.length - 1].createdAt : null;

      return {
        businessId: b.id,
        businessName: b.name,
        legalName: b.legalName || b.name,
        rif: b.rif || 'N/A',
        paymentPhone: b.paymentPhone || 'N/A',
        isActive: b.isActive,
        commissionPercentage: commissionRate,
        totalOrdersCount: deliveredOrders.length,
        totalSalesAmount: parseFloat(totalSales.toFixed(2)),
        commissionDueAmount: parseFloat(commissionDue.toFixed(2)),
        oldestOrderDate: oldestPendingDate,
      };
    });
  }

  async remove(id: string) {
    const order = await this.orderRepository.findOne({ where: { id } });
    if (!order) throw new NotFoundException(`Orden ${id} no encontrada`);
    return this.orderRepository.remove(order);
  }

  async findOne(id: string) {
    const order = await this.orderRepository.findOne({ 
      where: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
        ? { id }
        : /^\d+$/.test(id)
        ? { orderNumber: parseInt(id, 10) }
        : { id: '00000000-0000-0000-0000-000000000000' },
      relations: ['items', 'business', 'user', 'deliveryUser']
    });
    if (!order) throw new NotFoundException(`Orden ${id} no encontrada`);
    return order;
  }

  // --- CALIFICACIONES (1 A 5 ESTRELLAS) ---
  async rateOrder(
    id: string,
    body: {
      businessRating?: number;
      driverRating?: number;
      comment?: string;
    },
  ) {
    const order = await this.orderRepository.findOne({
      where: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
        ? { id }
        : /^\d+$/.test(id)
        ? { orderNumber: parseInt(id, 10) }
        : { id: '00000000-0000-0000-0000-000000000000' },
      relations: ['business', 'deliveryUser'],
    });

    if (!order) throw new NotFoundException(`Orden ${id} no encontrada`);

    if (body.businessRating) {
      order.businessRating = Math.max(1, Math.min(5, Number(body.businessRating)));
    }
    if (body.driverRating) {
      order.driverRating = Math.max(1, Math.min(5, Number(body.driverRating)));
    }
    if (body.comment) {
      order.ratingComment = body.comment.trim();
    }
    order.ratedAt = new Date();

    await this.orderRepository.save(order);

    // Recalcular promedio de estrellas del negocio si aplica
    if (order.business?.id && body.businessRating) {
      try {
        const stats = await this.orderRepository
          .createQueryBuilder('o')
          .select('AVG(o.businessRating)', 'avg')
          .addSelect('COUNT(o.businessRating)', 'cnt')
          .where('o.businessId = :bId', { bId: order.business.id })
          .andWhere('o.businessRating IS NOT NULL')
          .getRawOne();

        if (stats && stats.cnt > 0) {
          const newAvg = parseFloat(parseFloat(stats.avg).toFixed(1));
          const newCnt = parseInt(stats.cnt, 10);
          await this.businessRepository.update(order.business.id, {
            rating: newAvg,
            reviewsCount: newCnt,
          });
        }
      } catch (err) {
        console.warn('Error recalculando rating de negocio:', err);
      }
    }

    this.ordersGateway.notifyOrderUpdated(order);

    return {
      status: 'success',
      message: 'Calificación registrada exitosamente.',
      order,
    };
  }

  // --- REPORTE DE ERRORES / SOPORTE ADMIN ---
  async reportIssue(
    id: string,
    body: {
      reason: string;
      comment?: string;
    },
  ) {
    const order = await this.orderRepository.findOne({
      where: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
        ? { id }
        : /^\d+$/.test(id)
        ? { orderNumber: parseInt(id, 10) }
        : { id: '00000000-0000-0000-0000-000000000000' },
      relations: ['business', 'user', 'deliveryUser'],
    });

    if (!order) throw new NotFoundException(`Orden ${id} no encontrada`);

    order.supportTicketStatus = 'OPEN';
    order.supportTicketReason = body.reason || 'Problema con el pedido';
    order.supportTicketComment = body.comment || '';

    await this.orderRepository.save(order);

    // Alerta WebSocket en tiempo real al panel de administración
    this.ordersGateway.notifyOrderIssue(order, order.supportTicketReason, order.supportTicketComment);
    this.ordersGateway.notifyOrderUpdated(order);

    return {
      status: 'success',
      message: 'Tu reporte ha sido enviado. Un administrador de IGO te contactará.',
      order,
    };
  }

  // --- CHAT EN TIEMPO REAL CLIENTE <-> MOTORIZADO ---
  async addChatMessage(
    id: string,
    body: {
      senderId: string;
      senderName: string;
      senderRole: string;
      text: string;
    },
  ) {
    const order = await this.orderRepository.findOne({ where: { id } });
    if (!order) throw new NotFoundException(`Orden ${id} no encontrada`);

    const message = {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      senderId: body.senderId,
      senderName: body.senderName,
      senderRole: body.senderRole,
      text: body.text,
      timestamp: new Date().toISOString(),
    };

    const messages = Array.isArray(order.chatMessages) ? order.chatMessages : [];
    messages.push(message);
    order.chatMessages = messages;

    await this.orderRepository.save(order);

    // Emitir WebSocket a los participantes
    this.ordersGateway.server?.emit(`order:${order.id}:message`, message);
    this.ordersGateway.server?.emit('order:chat_message', { orderId: order.id, ...message });

    return message;
  }
}