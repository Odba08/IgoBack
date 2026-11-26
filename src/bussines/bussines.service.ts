import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { validate as isUUID } from 'uuid';

import { Business } from './entities/bussines.entity';
import { BussinesImage } from './entities/bussines-image.entity';

// DTOS
import { CreateBusinessDto } from './dto/create-bussines.dto';
import { UpdateBusinessDto } from './dto/update-bussines.dto';
import { Product } from 'src/products/entities/product.entity';
import { ProductImage } from 'src/products/entities/products-image.entity';
import { PaginationDto } from 'src/common/dtos/pagination.dto';
import { CreateProductDto } from 'src/products/dto/create-product.dto';
import { UpdateProductDto } from 'src/products/dto/update-product.dto';

@Injectable()
export class BussinessService {
  private readonly logger = new Logger('BussinessService');
  private allBusinessCache: { data: Business[]; expiresAt: number } | null = null;
  private readonly CACHE_TTL_MS = 30000;

  private invalidateCache() {
    this.allBusinessCache = null;
  }

  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,

    @InjectRepository(Business)
    private readonly businessRepository: Repository<Business>,

    @InjectRepository(ProductImage)
    private readonly productImageRepository: Repository<ProductImage>,

    @InjectRepository(BussinesImage)
    private readonly businessImageRepository: Repository<BussinesImage>,

    private readonly dataSource: DataSource,
  ) {}

  // ================== BUSINESS ==================

  async createBusiness(createBusinessDto: CreateBusinessDto): Promise<Business> {
    // 1. Extraemos categoryId igual que hicimos en el update
    const { images = [], categoryId, ...businessDetails } = createBusinessDto;

    const business = this.businessRepository.create({
      ...businessDetails,
      
      // 2. CONECTAMOS LA RELACIÓN
      // Si existe el ID, creamos el objeto de conexión. Si no, lo dejamos null.
      category: categoryId ? { id: categoryId } : null,
      
      images: images.map((url) =>
        this.businessImageRepository.create({ url }),
      ),
    });

    await this.businessRepository.save(business);
    this.invalidateCache();
    
    // 3. Retornamos usando findBusinessById para asegurar que traiga la relación completa
    return this.findBusinessById(business.id);
  }
    
  async findAllBusiness(paginationDto?: PaginationDto) {
    const { limit, offset } = paginationDto || {};
    if (!limit && !offset && this.allBusinessCache && Date.now() < this.allBusinessCache.expiresAt) {
      return this.allBusinessCache.data;
    }
    const result = await this.businessRepository.find({
      ...(limit ? { take: limit } : {}),
      ...(offset ? { skip: offset } : {}),
      relations: { images: true },
    });
    if (!limit && !offset) {
      this.allBusinessCache = { data: result, expiresAt: Date.now() + this.CACHE_TTL_MS };
    }
    return result;
  }

 async findBusinessById(id: string): Promise<Business> {
    const business = await this.businessRepository.findOne({
      where: { id },
      relations: [
        'images', 
        'category',         // Categoría del Negocio (Ej: Gimnasio)
        'products',         // Trae los productos
        'products.menuCategory' // <--- EL CAMBIO CRÍTICO: Trae la categoría de CADA producto
      ], 
    });
    
    if (!business) {
      throw new NotFoundException(`Business with id ${id} not found`);
    }

    if (business.products) {
      business.products = business.products.filter(product => product.isApproved);
    }

    return business;
  }

  // --- AQUÍ ESTÁ EL CAMBIO CLAVE ---
  async updateBusiness(
    id: string,
    updateBusinessDto: UpdateBusinessDto,
  ): Promise<Business> {
    
    // 1. Desestructuramos categoryId por separado
    const { images, categoryId, ...toUpdate } = updateBusinessDto;

    // 2. Preload fusiona los datos y convierte el ID en Relación
    const business = await this.businessRepository.preload({
      id,
      ...toUpdate,
      // Si viene categoryId, creamos el objeto que TypeORM necesita
      category: categoryId ? { id: categoryId } : undefined, 
    });

    if (!business) {
      throw new NotFoundException(`Business with id ${id} not found`);
    }

    // 3. Lógica de Imágenes (Se mantiene tu lógica de Transacción)
    if (images) {
      const queryRunner = this.dataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();
      
      try {
        await queryRunner.manager.delete(BussinesImage, { bussines: { id } });
        
        business.images = images.map(url => 
            this.businessImageRepository.create({ url })
        );
        
        await queryRunner.manager.save(business);
        await queryRunner.commitTransaction();
      } catch (error) {
        await queryRunner.rollbackTransaction();
        this.handleDBExceptions(error);
      } finally {
        await queryRunner.release();
      }
    } else {
        // Si no hay imágenes, guardamos los cambios (incluyendo la categoría nueva)
        await this.businessRepository.save(business);
    }

    this.invalidateCache();
    return this.findBusinessById(id);
  }

  async removeBusiness(id: string) {
    const business = await this.findBusinessById(id);
    await this.businessRepository.remove(business);
    this.invalidateCache();
  }

  async setAllBusinessesOpenStatus(isOpen: boolean) {
    await this.businessRepository
      .createQueryBuilder()
      .update(Business)
      .set({ isOpen })
      .execute();
    this.invalidateCache();
    return { ok: true, isOpen };
  }

  // ================== PRODUCTS dentro de BUSINESS ==================
  
 // ================== PRODUCTS dentro de BUSINESS ==================
  
  async createForBusiness(
    businessId: string,
    createProductDto: CreateProductDto,
  ) {
    // 1. DESESTRUCTURAR menuCategoryId AQUÍ TAMBIÉN
    const { images = [], menuCategoryId, ...productDetails } = createProductDto; // <<< AGREGADO menuCategoryId

    const business = await this.businessRepository.findOne({
      where: { id: businessId },
    });
    if (!business) {
      throw new NotFoundException(`Business with id ${businessId} not found`);
    }

    const trimmedTitle = productDetails.title?.trim();
    if (trimmedTitle) {
      const existingProduct = await this.productRepository
        .createQueryBuilder('product')
        .where('product.business_id = :businessId', { businessId })
        .andWhere('LOWER(TRIM(product.title)) = LOWER(:title)', { title: trimmedTitle })
        .getOne();

      if (existingProduct) {
        throw new BadRequestException(
          `Ya existe un producto con el nombre "${trimmedTitle}" en este negocio.`
        );
      }
    }

    const product = this.productRepository.create({
      ...productDetails,
      isApproved: createProductDto.isApproved !== undefined ? createProductDto.isApproved : true,
      images: images.map((url) =>
        this.productImageRepository.create({ url }),
      ),
      business,
      
      // 2. ASIGNAR LA RELACIÓN
      menuCategory: menuCategoryId ? { id: menuCategoryId } : null, // <<< ASIGNACIÓN VITAL
    });

    await this.productRepository.save(product);
    return { ...product, images };
  }
  async findAllForBusiness(
    businessId: string,
    paginationDto?: PaginationDto,
  ) {
    const { limit, offset } = paginationDto || {};

    const business = await this.findBusinessById(businessId);

    const products = await this.productRepository.find({
      where: { business: { id: business.id } },
      ...(limit ? { take: limit } : {}),
      ...(offset ? { skip: offset } : {}),
      relations: { images: true, menuCategory: true, business: true },
      order: { title: 'ASC' },
    });

    return products.map((product) => ({
      ...product,
      images: product.images ? product.images.map((img) => typeof img === 'string' ? img : img.url) : [],
    }));
  }

  async findOneForBusiness(businessId: string, productId: string) {
    const product = await this.productRepository.findOne({
      where: { id: productId, business: { id: businessId } },
      relations: { images: true, business: true, menuCategory: true },
    });

    if (!product) {
      throw new NotFoundException(
        `Product with id ${productId} not found in business ${businessId}`,
      );
    }

    return {
      ...product,
      images: product.images.map((img) => img.url),
    };
  }

  async updateForBusiness(
    businessId: string,
    productId: string,
    updateProductDto: UpdateProductDto,
  ) {
    const { images, menuCategoryId, ...toUpdate } = updateProductDto;

    const product = await this.productRepository.findOne({
      where: { id: productId, business: { id: businessId } },
      relations: { images: true, business: true, menuCategory: true },
    });

    if (!product) {
      throw new NotFoundException(
        `Product with id ${productId} not found in business ${businessId}`,
      );
    }

    if (toUpdate.title) {
      const trimmedTitle = toUpdate.title.trim();
      const existingProduct = await this.productRepository
        .createQueryBuilder('product')
        .where('product.business_id = :businessId', { businessId })
        .andWhere('product.id != :productId', { productId })
        .andWhere('LOWER(TRIM(product.title)) = LOWER(:title)', { title: trimmedTitle })
        .getOne();

      if (existingProduct) {
        throw new BadRequestException(
          `Ya existe otro producto con el nombre "${trimmedTitle}" en este negocio.`
        );
      }
    }

    Object.assign(product, toUpdate);

    if (menuCategoryId !== undefined) {
      product.menuCategory = menuCategoryId ? ({ id: menuCategoryId } as any) : null;
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      if (images) {
        await queryRunner.manager.delete(ProductImage, {
          product: { id: productId },
        });
        product.images = images.map((url) =>
          this.productImageRepository.create({ url }),
        );
      }

      await queryRunner.manager.save(product);
      await queryRunner.commitTransaction();
      await queryRunner.release();

      return this.findOneForBusiness(businessId, productId);
    } catch (error) {
      await queryRunner.rollbackTransaction();
      await queryRunner.release();
      this.handleDBExceptions(error);
    }
  }

  async removeForBusiness(businessId: string, productId: string) {
    const product = await this.productRepository.findOne({
      where: { id: productId, business: { id: businessId } },
    });

    if (!product) {
      throw new NotFoundException(
        `Product with id ${productId} not found in business ${businessId}`,
      );
    }

    await this.productRepository.remove(product);
    return { message: `Product ${productId} removed successfully` };
  }

  async findBusinessByOwner(ownerId: string): Promise<Business | null> {
    return this.businessRepository.findOne({
      where: { ownerId },
      relations: [
        'images',
        'category',
        'products',
        'products.menuCategory'
      ],
    });
  }

  // ================== UTILS ==================

  private handleDBExceptions(error: any) {
    if (error.code === '23505') {
      throw new BadRequestException(error.detail);
    }
    this.logger.error(error);
    throw new InternalServerErrorException(
      'Unexpected error, check server logs',
    );
  }
}