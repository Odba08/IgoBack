import { Column, CreateDateColumn, Entity, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { OrderStatus } from '../enums/order-status.enum';
import { Business } from 'src/bussines/entities/bussines.entity';
import { User } from 'src/users/entities/user.entity';
import { OrderItem } from './order-item.entity';

@Entity('orders')
export class Order {

    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ type: 'int', generated: 'increment' })
    orderNumber: number;

    // --- RELACIÓN CON EL NEGOCIO (OBLIGATORIA PARA COMPRAS, OPCIONAL PARA ENVIOS/TAXI) ---
    @ManyToOne(() => Business, (business) => business.orders, { eager: true, nullable: true })
    business?: Business | null;

    // --- COORDENADAS Y DIRECCIÓN DE RECOGIDA (ORIGEN / PUNTO A) ---
    @Column('float', { nullable: true })
    pickupLat?: number;

    @Column('float', { nullable: true })
    pickupLong?: number;

    @Column('text', { nullable: true })
    pickupAddress?: string;

    // --- RELACIÓN CON EL USUARIO ---
    @ManyToOne(() => User, (user) => user.orders, { eager: true, nullable: true, onDelete: 'SET NULL' })
    user?: User | null;

    @ManyToOne(() => User, { eager: true, nullable: true, onDelete: 'SET NULL' })
    deliveryUser?: User | null;

    @Column('text', { nullable: true }) 
    userIdTemp: string;

    @Column('text', { default: 'Comida' })
    category: string; // 'Comida' | 'Mercado' | 'Compras' | 'Envíos' | 'Salud'

    @Column('text', { default: 'Moto' })
    shippingType: string; // 'Moto' | 'Carro' | 'Pickup'

    @Column('text', { default: 'Pago IGO' })
    paymentRecipient: string; // 'Pago Negocio' | 'Pago IGO' | 'Mix'

    // --- ESTADO DEL PEDIDO ---
    @Column({
        type: 'enum',
        enum: OrderStatus,
        default: OrderStatus.PENDING
    })
    status: OrderStatus;

    @Column('boolean', { default: false })
    isPaid: boolean;

    // Etapa del repartidor: 'TO_PICKUP' | 'ARRIVED_PICKUP' | 'ON_THE_WAY' | 'ARRIVED_DESTINATION' | 'DELIVERED'
    @Column('text', { nullable: true, default: 'TO_PICKUP' })
    driverStage?: string;

    // Código de 4 dígitos para validación de retiro / despacho
    @Column('text', { nullable: true })
    pickupCode?: string;

    // --- INFORMACIÓN DE ENTREGA (GEOLOCALIZACIÓN) ---
    @Column('float', { nullable: true })
    deliveryLat: number;

    @Column('float', { nullable: true })
    deliveryLong: number;

    @Column('text')
    deliveryAddress: string;

    // --- MONTOS (LOGÍSTICA Y DINERO) ---
    @Column('float', { default: 0 })
    totalItems: number; // Suma de productos

    @Column('float', { default: 0 })
    deliveryFee: number; // Costo del envío calculado

    @Column('float', { default: 0 })
    totalAmount: number; // Total final (Items + Envío)

    // --- DETALLE DE PRODUCTOS ---
    @OneToMany(() => OrderItem, (orderItem) => orderItem.order, { cascade: true })
    items: OrderItem[];

    @Column('text', { nullable: true })
    photoUrl?: string;

    @Column('text', { nullable: true })
    paymentCaptureUrl?: string;

    @Column('text', { nullable: true })
    paymentReference?: string; // Número de referencia del Pago Móvil

    @Column('text', { default: 'PAGO_MOVIL' })
    paymentMethod: string; // 'PAGO_MOVIL' | 'EFECTIVO' | 'ZELLE'

    @Column('timestamp without time zone', { nullable: true })
    verifiedAt?: Date; // Fecha de confirmación del pago por el admin

    @Column('timestamp without time zone', { nullable: true })
    acceptedAt?: Date;

    @Column('timestamp without time zone', { nullable: true })
    completedAt?: Date;

    @Column('float', { nullable: true })
    packageValue?: number;

    @Column('text', { nullable: true })
    packageSize?: string;

    @Column('boolean', { default: false })
    isInsured: boolean;

    // --- CALIFICACIONES (1 A 5 ESTRELLAS) ---
    @Column('float', { nullable: true })
    businessRating?: number;

    @Column('float', { nullable: true })
    driverRating?: number;

    @Column('text', { nullable: true })
    ratingComment?: string;

    @Column('timestamp without time zone', { nullable: true })
    ratedAt?: Date;

    // --- REPORTE DE ERRORES / SOPORTE ADMIN ---
    @Column('text', { nullable: true })
    supportTicketStatus?: string; // 'OPEN' | 'IN_PROGRESS' | 'RESOLVED'

    @Column('text', { nullable: true })
    supportTicketReason?: string;

    @Column('text', { nullable: true })
    supportTicketComment?: string;

    // --- HISTORIAL DE MENSAJES DE CHAT CLIENTE <-> MOTORIZADO ---
    @Column({ type: 'jsonb', default: () => "'[]'" })
    chatMessages: any[];

    // --- PARADAS INTERMEDIAS (WAYPOINTS PARA IGO MOTO / TAXI / FAVOR) ---
    @Column({ type: 'jsonb', default: () => "'[]'" })
    stops: Array<{ latitude: number; longitude: number; address: string }>;

    // --- TIMESTAMPS ---
    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;
}