import { Component, DestroyRef, ElementRef, HostListener, inject, OnInit, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, forkJoin, map, of, Subject, switchMap } from 'rxjs';
import * as XLSX from 'xlsx';
import { ProductService } from '../../core/services/product.service';
import { SaleService } from '../../core/services/sale.service';
import { CompanyService } from '../../core/services/company.service';
import { CustomerService } from '../../core/services/customer.service';
import { CustomerResponse, CustomerSearchItem, BILLING_IVA_CONDITION_OPTIONS } from '../../core/models/customer.models';
import { ProductResponse, productPublicPrice } from '../../core/models/product.models';
import { CcCancelRefundMode, CreateSaleRequest, SaleDetailResponse, SaleResponse, SaleSourceChannel, SALE_SOURCE_CHANNELS, CreateSaleResponse, cancelInvoicingNotice, CancelInvoicingNotice, fiscalDocumentLabel, fiscalNumberLabel, saleCreatedNotice, invoicingCustomerIssue, InvoiceLetter, suggestedInvoiceLetter, isValidCuit, SaleFiscalReceiversResponse, applyGeneralDiscount, saleDiscountIssue, SALE_INVOICING_STATUS } from '../../core/models/sale.models';
import { ToastService } from '../../shared/services/toast.service';
import { PendingTradeInService } from '../../shared/services/pending-trade-in.service';
import { BranchService } from '../../core/services/branch.service';
import { BranchResponse } from '../../core/models/branch.models';
import { CashService } from '../../core/services/cash.service';
import { CashDrawerResponse } from '../../core/models/cash.models';
import { StockService } from '../../core/services/stock.service';
import { BranchProductStockResponse } from '../../core/models/stock.models';
import { EmployeeService } from '../../core/services/employee.service';
import { DriverResponse } from '../../core/models/employee.models';
import { VehicleService } from '../../core/services/vehicle.service';
import { VehicleResponse } from '../../core/models/vehicle.models';
import { SaleTransportResponse } from '../../core/models/transport.models';
import { OnboardingService } from '../../core/services/onboarding.service';
import { OnboardingBannerComponent } from '../../shared/components/onboarding-banner/onboarding-banner.component';
import { AuthService } from '../../core/services/auth.service';
import { PermissionCodes } from '../../core/models/permission.models';
import { RemitoPdfService } from '../../shared/services/remito-pdf.service';
import { SaleFiscalPdfService } from '../../shared/services/sale-fiscal-pdf.service';
import { SaleNotesComponent } from '../../shared/components/sale-notes/sale-notes.component';
import { CcCancelRefundOptionsComponent } from '../../shared/components/cc-cancel-refund-options/cc-cancel-refund-options.component';
import { extractApiError } from '../../shared/utils/api-error.util';
import { RequestAttempt } from '../../shared/utils/request-attempt.util';
import { canDownloadSaleCreditNote, canDownloadSaleInvoice } from '../../shared/utils/sale-fiscal-documents.util';
import { ConfirmationService } from '../../shared/services/confirmation.service';
import {
    CreditNoteAction,
    creditNoteReceiverConfirmation,
    isInvoiceReceiverChanged,
    receiverLabel,
    regularizationConfirmation
} from '../../shared/utils/fiscal-receivers.util';
import { hasActiveLinkedCreditNotes, linkedCreditNotesConfirmation } from '../../shared/utils/linked-credit-notes.util';
import { SalePaymentInlineComponent } from '../../shared/components/sale-payment-inline/sale-payment-inline.component';
import { SearchableSelectComponent, SearchableSelectOption } from '../../shared/components/searchable-select/searchable-select.component';
import { InvoicingControlComponent } from './components/invoicing-control/invoicing-control.component';
import { InvoiceLetterSwitchComponent } from './components/invoice-letter-switch/invoice-letter-switch.component';
import { QuickSaleWorkspaceComponent } from './components/quick-sale-workspace/quick-sale-workspace.component';
import {
    QuickSaleSummaryComponent,
    QuickSaleSummaryItem
} from './components/quick-sale-summary/quick-sale-summary.component';
import { SaleActionsMenuComponent } from './components/sale-actions-menu/sale-actions-menu.component';
import { SalesManagementComponent } from './components/sales-management/sales-management.component';
import { SaleListItemComponent } from './components/sale-list-item/sale-list-item.component';
import { SaleDiscountControlComponent } from './components/sale-discount-control/sale-discount-control.component';
import { BankService } from '../../core/services/bank.service';
import { BankResponse } from '../../core/models/bank.models';
import {
    SalePaymentDraftState,
    createEmptySalePaymentDraftState,
    hasCashPayment,
    mapSalePaymentDraftState,
    normalizeSalePayments,
    normalizeSaleTradeIns,
    pendingTradeInLines,
    dropPendingTradeInLines,
    describeTradeInLine,
    paymentMethodSummary,
    salePaymentRequestFrom,
    SALE_PAYMENT_METHOD_CASH,
    SALE_PAYMENT_METHODS,
    roundMoney
} from '../../core/models/sale-payment.models';
import { emptySaleDiscountDraft, QuickSaleStage, SaleDiscountDraft, SalesPageMode, SaleUiAction } from './sales-page-ui.models';
import { ProductPickerModalComponent } from '../../shared/components/product-picker-modal/product-picker-modal.component';
import { ReportChip, ReportChipDef, ReportFiltersComponent, clearReportFilter, reportChips } from '../../shared/components/filter-bar';
import { UiButtonComponent, UiEmptyComponent, UiModalComponent } from '../../shared/ui';
import { ProductPickerRow, ProductPickerSelection, toProductPickerRow } from '../../shared/components/product-picker-modal/product-picker-modal.models';

/** El back pide elegir que hacer con lo cobrado de una venta CC antes de anularla. */
const REFUND_MODE_REQUIRED = 'Sales.Cancel.RefundModeRequired';

function localDateString(date = new Date()): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

@Component({
    selector: 'app-sales-page',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        ReactiveFormsModule,
        RouterModule,
        OnboardingBannerComponent,
        SalePaymentInlineComponent,
        SearchableSelectComponent,
        InvoicingControlComponent,
        InvoiceLetterSwitchComponent,
        QuickSaleWorkspaceComponent,
        QuickSaleSummaryComponent,
        SaleActionsMenuComponent,
        SaleNotesComponent,
        CcCancelRefundOptionsComponent,
        SalesManagementComponent,
        SaleListItemComponent,
        SaleDiscountControlComponent,
        ProductPickerModalComponent,
        ReportFiltersComponent,
        UiButtonComponent,
        UiEmptyComponent,
        UiModalComponent
    ],
    templateUrl: './sales-page.component.html',
    styleUrls: ['./sales-page.component.css']
})
export class SalesPageComponent implements OnInit {
    readonly permissionCodes = PermissionCodes;
    @ViewChild('createProductDraft') createProductDraft?: ElementRef<HTMLElement>;
    @ViewChild('editProductPicker') editProductPicker?: ElementRef<HTMLElement>;
    @ViewChild('editSection') editSection?: ElementRef<HTMLElement>;

    lineForm: FormGroup;
    filterForm: FormGroup;
    editLineForm: FormGroup;
    editMetaForm: FormGroup;
    transportForm: FormGroup;
    products: ProductResponse[] = [];
    branches: BranchResponse[] = [];
    createDrawers: CashDrawerResponse[] = [];
    editDrawers: CashDrawerResponse[] = [];
    createStockByProductId = new Map<string, BranchProductStockResponse>();
    editStockByProductId = new Map<string, BranchProductStockResponse>();
    editOriginalQuantitiesByProductId = new Map<string, number>();
    drivers: DriverResponse[] = [];
    vehicles: VehicleResponse[] = [];
    banks: BankResponse[] = [];
    draftItems: DraftItem[] = [];
    sales: SaleResponse[] = [];
    editItems: DraftItem[] = [];
    editingSale: SaleResponse | null = null;
    transportingSale: SaleResponse | null = null;
    currentTransport: SaleTransportResponse | null = null;
    loadingProducts = false;
    loadingSales = false;
    saving = false;
    /** Id del intento de alta: el mismo si se reintenta la misma venta, nuevo cuando se crea o cambia. */
    private readonly createAttempt = new RequestAttempt();
    savingEdit = false;
    showStaleCashSessionModal = false;
    showNoCashSessionModal = false;
    deletingSaleId: string | null = null;
    cancelingSaleId: string | null = null;
    quickPayingSaleId: string | null = null;
    sendingSaleWhatsAppId: string | null = null;
    editProductQuery = '';
    showEditProductResults = false;
    createProductModalOpen = false;
    createPickerRows: ProductPickerRow[] = [];
    createCustomerId: string | null = null;
    /** Cliente elegido en el alta; hace falta su condicion de IVA y CUIT para validar la factura. */
    createCustomer: CustomerSearchItem | null = null;
    createCustomerQuery = '';
    createCustomerSuggestions: CustomerSearchItem[] = [];
    showCreateCustomerResults = false;
    private readonly destroyRef = inject(DestroyRef);
    private readonly confirmation = inject(ConfirmationService);
    // Búsquedas con debounce + switchMap (cancela la request anterior → sin race conditions).
    private readonly customerSearch$ = new Subject<string>();
    private readonly addressSearch$ = new Subject<string>();
    quickCreateCustomerOpen = false;
    quickCreateCustomerName = '';
    quickCreateCustomerPhone = '';
    quickCreateCustomerSaving = false;
    quickCreateCustomerTaxId = '';
    quickCreateCustomerIvaCondition: number | null = null;
    /** El vendedor eligio la letra a mano: desde ahi elegir cliente ya no la cambia sola. */
    invoiceLetterTouched = false;
    readonly quickCustomerIvaConditionOptions: SearchableSelectOption[] = [...BILLING_IVA_CONDITION_OPTIONS];
    /** El vendedor abrio "Datos de facturacion" en el alta rapida aunque la venta no se facture. */
    quickCreateBillingOpen = false;
    deliveryAddressSuggestions: string[] = [];
    showDeliveryAddressSuggestions = false;
    createPaymentState: SalePaymentDraftState = createEmptySalePaymentDraftState();
    editPaymentState: SalePaymentDraftState = createEmptySalePaymentDraftState();
    defaultNoDeliverySurcharge = 0;
    /** Tope del descuento minorista que fijo el dueño. 0 = deshabilitado: el control no se muestra. */
    maxRetailDiscountPercent = 0;
    createDiscount: SaleDiscountDraft = emptySaleDiscountDraft();
    editDiscount: SaleDiscountDraft = emptySaleDiscountDraft();
    /** % que la venta en edicion ya tenia: si no cambia no se vuelve a validar contra el tope (igual que el back). */
    editOriginalDiscountPercent = 0;
    activeMode: SalesPageMode = 'sell';
    activeCreateStage: QuickSaleStage = 'config';
    /** Muestra contacto y observaciones aunque la venta sea con retiro. */
    showCreateContact = false;
    showOnboardingCompleteNotice = false;
    infoModal: { title: string; rows: Array<{ label: string; value: string }> } | null = null;
    cancelSaleModal: SaleResponse | null = null;
    /**
     * Lo ya cobrado de la venta CC que se anula. Sale del detalle (la lista no lo trae) y se consulta al abrir el
     * modal: null mientras tanto, y confirmar queda deshabilitado hasta tenerlo.
     */
    cancelSaleCcPaid: number | null = 0;
    cancelRefundMode = CcCancelRefundMode.Credit;
    expandedSaleId: string | null = null;
    invoicingSaleId: string | null = null;
    /** Venta con una NC (reintento o regularizacion) en curso. */
    creditNoteBusySaleId: string | null = null;
    /** A quien se emitieron la factura, su NC y su ND, por venta (se piden al desplegar una venta facturada). */
    readonly fiscalReceiversBySaleId = new Map<string, SaleFiscalReceiversResponse>();
    readonly receiverLabel = receiverLabel;
    companyAutomaticInvoicing = false;
    whatsAppEnabled = false;
    whatsAppPhoneNumber: string | null = null;
    readonly salesPageSizeOptions = [10, 25, 50];
    readonly detailPageSize = 5;
    readonly saleStatusOptions: SearchableSelectOption[] = [
        { value: 1, label: 'En espera' },
        { value: 2, label: 'Pagada' }
    ];
    readonly saleFilterStatusOptions: SearchableSelectOption[] = [
        { value: 1, label: 'En espera' },
        { value: 2, label: 'Pagada' },
        { value: 3, label: 'Cancelada' }
    ];
    /** Mismos estados que la linea de facturacion del listado. */
    readonly invoicingFilterOptions: SearchableSelectOption[] = [
        { value: 1, label: 'Sin facturar' },
        { value: 3, label: 'Facturada' },
        { value: 2, label: 'En trámite' },
        { value: 4, label: 'Rechazada' },
        { value: 5, label: 'Anulada' }
    ];
    /** Se arma una vez al cargar productos: como getter se recalcularia en cada ciclo de deteccion. */
    productFilterOptions: SearchableSelectOption[] = [];
    /** Todos los vehiculos, activos o no: una venta vieja puede haber salido en uno que ya se dio de baja. */
    vehicleFilterOptions: SearchableSelectOption[] = [];
    readonly transportStatusOptions: SearchableSelectOption[] = [
        { value: 'pending', label: 'Pendiente' },
        { value: '1', label: 'Asignado' },
        { value: '2', label: 'En tránsito' },
        { value: '3', label: 'Entregado' },
        { value: '4', label: 'Cancelado' }
    ];
    currentSalesPage = 1;
    salesPageSize = 10;
    private readonly detailPageBySaleId = new Map<string, number>();
    readonly saleSourceChannels = SALE_SOURCE_CHANNELS;
    showCreateChannelDrop = false;
    showEditChannelDrop   = false;
    channelPopupSale: SaleResponse | null = null;
    channelPopupValue: SaleSourceChannel | null = null;
    savingChannel = false;
    showDrawerOverrideConfirm = false;
    pendingOverrideDrawerId: string | null = null;
    pendingOverrideIsCreate = true;

    constructor(
        private fb: FormBuilder,
        private productService: ProductService,
        private saleService: SaleService,
        private companyService: CompanyService,
        private customerService: CustomerService,
        private branchService: BranchService,
        private cashService: CashService,
        private stockService: StockService,
        private employeeService: EmployeeService,
        private vehicleService: VehicleService,
        private toast: ToastService,
        private pendingTradeIn: PendingTradeInService,
        private onboardingService: OnboardingService,
        private bankService: BankService,
        private remitoPdf: RemitoPdfService,
        private saleFiscalPdf: SaleFiscalPdfService,
        private router: Router,
        public auth: AuthService
    ) {
        this.lineForm = this.fb.group({
            branchId: ['', Validators.required],
            idSaleStatus: [1, Validators.required],
            hasDelivery: [false],
            cashDrawerId: [''],
            sourceChannel: [null, Validators.required],
            deliveryAddress: [''],
            contactPhone: [''],
            notes: [''],
            requestInvoicing: [false],
            invoiceLetter: [InvoiceLetter.B],
            productId: ['', Validators.required],
            quantity: [1, [Validators.required, Validators.min(1)]]
        });
        this.editLineForm = this.fb.group({
            productId: ['', Validators.required],
            quantity: [1, [Validators.required, Validators.min(1)]]
        });
        this.editMetaForm = this.fb.group({
            branchId: ['', Validators.required],
            idSaleStatus: [1, Validators.required],
            hasDelivery: [false],
            cashDrawerId: [''],
            sourceChannel: [null],
            deliveryAddress: [''],
            contactPhone: ['']
        });
        this.transportForm = this.fb.group({
            driverEmployeeId: ['', Validators.required],
            vehicleId: ['', Validators.required],
            notes: ['']
        });
        const today = localDateString();
        this.filterForm = this.fb.group({ dateFrom: [today], dateTo: [''], idSaleStatus: [''], sourceChannel: [''], transportStatus: [''], vehiclePlate: [''], code: [''], phone: [''], deliveryAddress: [''], invoicingStatus: [''], productId: [''] });
    }

    ngOnInit(): void {
        this.customerSearch$.pipe(
            debounceTime(300),
            distinctUntilChanged(),
            switchMap(q => this.customerService.searchCustomers(q).pipe(
                catchError(() => of([] as CustomerSearchItem[])))),
            takeUntilDestroyed(this.destroyRef)
        ).subscribe(results => this.createCustomerSuggestions = results);

        this.addressSearch$.pipe(
            debounceTime(300),
            distinctUntilChanged(),
            switchMap(v => v.trim()
                ? this.saleService.searchDeliveryAddresses(v).pipe(catchError(() => of([] as string[])))
                : of([] as string[])),
            takeUntilDestroyed(this.destroyRef)
        ).subscribe(results => this.deliveryAddressSuggestions = results);

        this.showOnboardingCompleteNotice = this.onboardingService.consumeCompletionNotice();
        this.loadProducts();
        this.loadBranches();
        this.loadSales();
        this.loadDrivers();
        this.loadVehicles();
        this.loadWhatsAppConfig();
        this.bankService.listBanks(true, 'all').subscribe({ next: banks => this.banks = banks, error: () => {} });
    }

    get selectedProduct(): ProductResponse | null {
        return this.findProduct(this.lineForm.get('productId')?.value);
    }

    /** Renglones + recargo sin envio, antes del descuento general. */
    get draftSubtotal(): number {
        return roundMoney(this.sum(this.draftItems) + this.createAutoSurcharge);
    }

    /** Lo que se cobra (sin el recargo de tarjeta, que va despues y sobre este total). */
    get draftTotal(): number {
        return applyGeneralDiscount(this.draftSubtotal, this.createDiscount.percent);
    }

    get draftEffectiveTotal(): number {
        const cardSurcharge = roundMoney(this.createPaymentState.payments.reduce((sum, p) => sum + (p.cardSurchargeAmt ?? 0), 0));
        return roundMoney(this.draftTotal + cardSurcharge);
    }

    get quickSaleSummaryItems(): QuickSaleSummaryItem[] {
        return this.draftItems.map(item => ({
            id: item.product.id,
            label: `${item.product.brand} / ${item.product.name}`,
            quantity: item.quantity,
            subtotal: item.total
        }));
    }

    get editSubtotal(): number {
        return roundMoney(this.sum(this.editItems) + this.editAutoSurcharge);
    }

    get editTotal(): number {
        return applyGeneralDiscount(this.editSubtotal, this.editDiscount.percent);
    }

    /**
     * El descuento minorista se edita si el dueño fijo un tope, o si la venta ya traia uno (para poder
     * verlo o quitarlo). Las ventas CC no lo muestran: su descuento sale del alta CC y se reenvia tal cual.
     */
    get showEditDiscount(): boolean {
        return !!this.editingSale
            && !this.editingSale.isCuentaCorriente
            && (this.maxRetailDiscountPercent > 0 || this.editOriginalDiscountPercent > 0);
    }

    get createAutoSurcharge(): number {
        if (this.createPaymentState.hasTradeIn) return 0;
        return roundMoney(
            this.draftItems.reduce((sum, item) => sum + item.quantity * this.getProductSurcharge(item.product), 0)
        );
    }

    get editAutoSurcharge(): number {
        if (this.editPaymentState.hasTradeIn) return 0;
        return roundMoney(
            this.editItems.reduce((sum, item) => sum + item.quantity * this.getProductSurcharge(item.product), 0)
        );
    }

    private getProductSurcharge(product: ProductResponse): number {
        if (product.noDeliverySurcharge != null && product.noDeliverySurcharge > 0) {
            return product.noDeliverySurcharge;
        }
        return this.defaultNoDeliverySurcharge;
    }

    get isCreatePaid(): boolean {
        return Number(this.lineForm.get('idSaleStatus')?.value ?? 1) === 2;
    }

    get isEditPaid(): boolean {
        return Number(this.editMetaForm.get('idSaleStatus')?.value ?? 1) === 2;
    }

    get requiresCreateCashDrawer(): boolean {
        return this.isCreatePaid && hasCashPayment(this.createPaymentState);
    }

    get requiresEditCashDrawer(): boolean {
        return this.isEditPaid && hasCashPayment(this.editPaymentState);
    }

    get activeVehicles(): VehicleResponse[] {
        return this.vehicles.filter(vehicle => vehicle.isActive);
    }

    get branchOptions(): SearchableSelectOption[] {
        return this.branches.map(branch => ({
            value: branch.id,
            label: branch.name
        }));
    }

    get driverOptions(): SearchableSelectOption[] {
        return this.drivers.map(driver => ({
            value: driver.employeeId,
            label: driver.fullName
        }));
    }

    get vehicleOptions(): SearchableSelectOption[] {
        return this.activeVehicles.map(vehicle => ({
            value: vehicle.id,
            label: `${vehicle.plate} / ${vehicle.model}`,
            meta: vehicle.model
        }));
    }

    get salesPageSizeSelectOptions(): SearchableSelectOption[] {
        return this.salesPageSizeOptions.map(option => ({
            value: option,
            label: String(option)
        }));
    }

    get editProductSuggestions(): ProductResponse[] {
        return this.filterProducts(this.editProductQuery);
    }

    get totalSalesPages(): number {
        return Math.max(1, Math.ceil(this.sales.length / this.salesPageSize));
    }

    get pagedSales(): SaleResponse[] {
        const start = (this.currentSalesPage - 1) * this.salesPageSize;
        return this.sales.slice(start, start + this.salesPageSize);
    }

    get salesPageStart(): number {
        if (this.sales.length === 0) {
            return 0;
        }

        return ((this.currentSalesPage - 1) * this.salesPageSize) + 1;
    }

    get salesPageEnd(): number {
        if (this.sales.length === 0) {
            return 0;
        }

        return Math.min(this.currentSalesPage * this.salesPageSize, this.sales.length);
    }

    setActiveMode(mode: SalesPageMode): void {
        this.activeMode = mode;
    }

    setActiveCreateStage(stage: QuickSaleStage): void {
        this.activeCreateStage = stage;
    }

    handleSummaryProductsRequested(): void {
        this.activeCreateStage = 'products';
        window.setTimeout(() => {
            const productDraft = this.createProductDraft?.nativeElement;
            productDraft?.focus({ preventScroll: true });
            productDraft?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    }

    get isCreateConfigComplete(): boolean {
        return Boolean(
            this.lineForm.get('branchId')?.valid
            && this.lineForm.get('sourceChannel')?.valid
        );
    }

    get isCreateProductsComplete(): boolean {
        return this.draftItems.length > 0;
    }

    get hasActiveOptionalSaleFilters(): boolean {
        const raw = this.filterForm.getRawValue();
        return [
            raw.code,
            raw.dateTo,
            raw.idSaleStatus,
            raw.sourceChannel,
            raw.transportStatus,
            raw.vehiclePlate,
            raw.invoicingStatus,
            raw.productId,
            raw.phone,
            raw.deliveryAddress
        ].some(value => value !== null && value !== undefined && String(value).trim() !== '');
    }

    get createBranchLabel(): string {
        const branchId = this.lineForm.get('branchId')?.value;
        return this.branches.find(branch => branch.id === branchId)?.name ?? 'Sin seleccionar';
    }

    get createChannelLabel(): string {
        const channel = this.optionalNumber(this.lineForm.get('sourceChannel')?.value);
        return this.saleSourceChannels.find(item => item.value === channel)?.label ?? 'Sin seleccionar';
    }

    get createDeliveryLabel(): string {
        if (!this.lineForm.get('hasDelivery')?.value) {
            return 'Retira cliente';
        }

        return this.lineForm.get('deliveryAddress')?.value || 'Con envío';
    }

    get createCustomerLabel(): string {
        return this.createCustomerId ? this.createCustomerQuery : 'Consumidor final';
    }

    handleQuickSalePrimaryAction(): void {
        if (this.activeCreateStage === 'config') {
            this.activeCreateStage = 'products';
            return;
        }

        if (this.activeCreateStage === 'products') {
            this.activeCreateStage = 'payment';
            return;
        }

        this.createSale();
    }

    handleSaleUiAction(sale: SaleResponse, action: SaleUiAction): void {
        switch (action) {
            case 'details':
                this.toggleSaleDetails(sale.id);
                break;
            case 'customer':
                this.openCustomerInfo(sale);
                break;
            case 'driver':
                this.openDriverInfo(sale);
                break;
            case 'vehicle':
                this.openVehicleInfo(sale);
                break;
            case 'transport':
                this.openTransport(sale);
                break;
            case 'channel':
                this.openChannelPopup(sale);
                break;
            case 'excel':
                this.exportSaleExcel(sale);
                break;
            case 'pdf':
                this.exportSalePdf(sale);
                break;
            case 'remito':
                this.exportRemitoTraslado(sale);
                break;
            case 'invoice':
                this.downloadInvoicePdf(sale);
                break;
            case 'creditNote':
                this.downloadCreditNotePdf(sale);
                break;
            case 'whatsapp':
                this.sendSaleWhatsApp(sale);
                break;
            case 'cancel':
                this.requestCancelSale(sale);
                break;
            case 'edit':
                this.beginEdit(sale);
                break;
            case 'pay':
                this.markAsPaid(sale);
                break;
        }
    }

    handleCreateBranchChange(): void {
        const branchId = this.lineForm.get('branchId')?.value ?? '';
        this.lineForm.patchValue({ cashDrawerId: '' });
        this.loadDrawers(branchId, true);
        this.loadStockForBranch(branchId, true);
    }

    handleEditStatusChange(): void {
        if (this.isEditPaid) {
            const branchId = this.editMetaForm.get('branchId')?.value ?? '';
            this.editMetaForm.patchValue({ cashDrawerId: '' });
            this.loadDrawers(branchId, false);
            return;
        }

        this.editMetaForm.patchValue({ cashDrawerId: '' });
    }

    setCreateCashDrawerId(value: string | null): void {
        const assignedId = this.auth.currentUser?.assignedCashDrawerId ?? null;
        if (assignedId && value && value !== assignedId && !this.auth.hasPermission(PermissionCodes.cashDrawerViewAll)) {
            this.pendingOverrideDrawerId = value;
            this.pendingOverrideIsCreate = true;
            this.showDrawerOverrideConfirm = true;
            return;
        }
        this.lineForm.patchValue({ cashDrawerId: value ?? '' });
    }

    setEditCashDrawerId(value: string | null): void {
        const assignedId = this.auth.currentUser?.assignedCashDrawerId ?? null;
        if (assignedId && value && value !== assignedId && !this.auth.hasPermission(PermissionCodes.cashDrawerViewAll)) {
            this.pendingOverrideDrawerId = value;
            this.pendingOverrideIsCreate = false;
            this.showDrawerOverrideConfirm = true;
            return;
        }
        this.editMetaForm.patchValue({ cashDrawerId: value ?? '' });
    }

    confirmDrawerOverride(): void {
        if (this.pendingOverrideIsCreate) {
            this.lineForm.patchValue({ cashDrawerId: this.pendingOverrideDrawerId ?? '' });
        } else {
            this.editMetaForm.patchValue({ cashDrawerId: this.pendingOverrideDrawerId ?? '' });
        }
        this.showDrawerOverrideConfirm = false;
        this.pendingOverrideDrawerId = null;
    }

    cancelDrawerOverride(): void {
        const assignedId = this.auth.currentUser?.assignedCashDrawerId ?? '';
        if (this.pendingOverrideIsCreate) {
            this.lineForm.patchValue({ cashDrawerId: assignedId });
        } else {
            this.editMetaForm.patchValue({ cashDrawerId: assignedId });
        }
        this.showDrawerOverrideConfirm = false;
        this.pendingOverrideDrawerId = null;
    }

    availableForCreate(productId: string): number {
        const base = this.createStockByProductId.get(productId)?.availableQuantity ?? 0;
        const current = this.draftItems.find(item => item.product.id === productId)?.quantity ?? 0;
        return Math.max(base - current, 0);
    }

    availableForEdit(productId: string): number {
        const base = this.editStockByProductId.get(productId)?.availableQuantity ?? 0;
        const original = this.editOriginalQuantitiesByProductId.get(productId) ?? 0;
        const current = this.editItems.find(item => item.product.id === productId)?.quantity ?? 0;
        return Math.max(base + original - current, 0);
    }

    addDraftItem(): void {
        this.addItem(this.lineForm, this.draftItems);
    }

    addEditItem(): void {
        this.addItem(this.editLineForm, this.editItems);
    }

    /** Aviso fiscal del modal de cancelar: la NC se emite sola si la venta esta facturada. */
    get cancelSaleInvoicingNotice(): CancelInvoicingNotice | null {
        return this.cancelSaleModal ? cancelInvoicingNotice(this.cancelSaleModal) : null;
    }

    private notifySaleCreated(response: CreateSaleResponse): void {
        const notice = saleCreatedNotice(response.code ? `Venta ${response.code} creada` : 'Venta creada', response.invoicing);
        this.toast.show(notice.message, notice.type, notice.duration);
    }

    /** El vendedor tildo "Emitir factura" (solo existe cuando la sucursal no factura sola). */
    get createInvoicingRequested(): boolean {
        return this.showInvoicingCheck && Boolean(this.lineForm.get('requestInvoicing')?.value);
    }

    /** Se sabe que la venta se va a facturar: la sucursal factura sola, o el vendedor lo pidio. */
    get createWillInvoice(): boolean {
        return this.automaticInvoicingForSelectedBranch || this.createInvoicingRequested;
    }

    get createInvoiceLetter(): InvoiceLetter {
        return Number(this.lineForm.get('invoiceLetter')?.value) === InvoiceLetter.A ? InvoiceLetter.A : InvoiceLetter.B;
    }

    /** Motivo por el que no se va a poder facturar al cliente elegido, si la venta se va a facturar. */
    get createInvoicingIssue(): string | null {
        return this.createWillInvoice ? invoicingCustomerIssue(this.createCustomer, this.createInvoiceLetter) : null;
    }

    setInvoicingRequested(requested: boolean): void {
        this.lineForm.patchValue({ requestInvoicing: requested });
    }

    setInvoiceLetter(value: InvoiceLetter | null): void {
        this.invoiceLetterTouched = true;
        this.lineForm.patchValue({ invoiceLetter: value ?? InvoiceLetter.B });
    }

    /** La letra la sugiere el cliente elegido, salvo que el vendedor ya la haya elegido a mano. */
    private applySuggestedInvoiceLetter(): void {
        if (!this.invoiceLetterTouched) {
            this.lineForm.patchValue({ invoiceLetter: suggestedInvoiceLetter(this.createCustomer) });
        }
    }

    /**
     * Los datos de facturacion se pueden cargar siempre (la venta puede facturarse despues, por
     * ejemplo como Factura A): cerrados por defecto, abiertos si la venta se va a facturar.
     */
    get quickCreateShowsBilling(): boolean {
        return this.createWillInvoice || this.quickCreateBillingOpen;
    }

    /**
     * Para Factura A el alta rapida exige condicion A y CUIT valido: si no, la venta no se podria crear.
     * En cualquier otro caso los datos son opcionales, pero un CUIT cargado tiene que ser valido.
     */
    get quickCreateBillingIssue(): string | null {
        if (!this.quickCreateShowsBilling) {
            return null;
        }
        const name = this.quickCreateCustomerName.trim() || 'el cliente';
        if (this.createWillInvoice && this.createInvoiceLetter === InvoiceLetter.A) {
            return invoicingCustomerIssue({
                name,
                taxId: this.quickCreateCustomerTaxId,
                ivaCondition: this.quickCreateCustomerIvaCondition
            }, InvoiceLetter.A);
        }
        const taxId = this.quickCreateCustomerTaxId.trim();
        return taxId && !isValidCuit(taxId) ? 'El CUIT no es válido: revisá los 11 dígitos.' : null;
    }

    handleCreateCustomerInput(query: string): void {
    this.createCustomerQuery = query;
    this.createCustomerId = null;
    this.createCustomer = null;
    this.applySuggestedInvoiceLetter();
    this.showCreateCustomerResults = true;
    this.customerSearch$.next(query);
}

selectCreateCustomer(customer: CustomerSearchItem): void {
    this.createCustomerId = customer.id;
    this.createCustomer = customer;
    this.createCustomerQuery = customer.fullName || customer.name || customer.email;
    this.applySuggestedInvoiceLetter();
    this.showCreateCustomerResults = false;
    this.createCustomerSuggestions = [];
}

clearCreateCustomer(): void {
    this.createCustomerId = null;
    this.createCustomer = null;
    this.applySuggestedInvoiceLetter();
    this.createCustomerQuery = '';
    this.createCustomerSuggestions = [];
    this.showCreateCustomerResults = false;
}

openQuickCreateCustomer(): void {
    this.quickCreateCustomerName = this.createCustomerQuery.trim();
    this.quickCreateCustomerPhone = '';
    this.quickCreateCustomerTaxId = '';
    // Si el vendedor va a hacer Factura A, lo mas probable es un Responsable Inscripto.
    this.quickCreateCustomerIvaCondition = this.createWillInvoice && this.createInvoiceLetter === InvoiceLetter.A ? 1 : null;
    this.quickCreateBillingOpen = false;
    this.quickCreateCustomerOpen = true;
    this.showCreateCustomerResults = false;
}

closeQuickCreateCustomer(): void {
    this.quickCreateCustomerOpen = false;
    this.quickCreateCustomerName = '';
    this.quickCreateCustomerPhone = '';
    this.quickCreateCustomerTaxId = '';
    this.quickCreateCustomerIvaCondition = null;
    this.quickCreateBillingOpen = false;
}

submitQuickCreateCustomer(): void {
    const name = this.quickCreateCustomerName.trim();
    if (!name || this.quickCreateBillingIssue) return;
    const withBilling = this.quickCreateShowsBilling;
    this.quickCreateCustomerSaving = true;
    this.customerService.createCustomer({
        name,
        email: null,
        phone: this.quickCreateCustomerPhone.trim() || null,
        taxId: withBilling ? (this.quickCreateCustomerTaxId.trim() || null) : null,
        ivaCondition: withBilling ? this.quickCreateCustomerIvaCondition : null,
    }).subscribe({
        next: (customer) => {
            this.quickCreateCustomerSaving = false;
            this.quickCreateCustomerOpen = false;
            this.createCustomerId = customer.id;
            // Lo que haga falta para validar la factura (condicion y CUIT) sale de la respuesta.
            this.createCustomer = { ...customer, creditBalance: customer.creditBalance ?? 0 };
            this.createCustomerQuery = customer.fullName || customer.name || name;
            this.applySuggestedInvoiceLetter();
            this.quickCreateCustomerName = '';
            this.quickCreateCustomerPhone = '';
            this.quickCreateCustomerTaxId = '';
            this.quickCreateCustomerIvaCondition = null;
            this.toast.success('Cliente creado');
        },
        error: () => {
            this.quickCreateCustomerSaving = false;
            this.toast.error('Error al crear el cliente');
        },
    });
}

handleDeliveryAddressInput(form: FormGroup, value: string): void {
    form.get('deliveryAddress')?.setValue(value, { emitEvent: false });
    this.showDeliveryAddressSuggestions = value.length > 0;
    if (!value.trim()) {
        this.deliveryAddressSuggestions = [];
        return;
    }
    this.addressSearch$.next(value);
}

selectDeliveryAddress(form: FormGroup, address: string): void {
    form.get('deliveryAddress')?.setValue(address);
    this.deliveryAddressSuggestions = [];
    this.showDeliveryAddressSuggestions = false;
}

    openCreateProductModal(): void {
        this.createPickerRows = this.products.map(product =>
            toProductPickerRow(product, this.availableForCreate(product.id))
        );
        this.createProductModalOpen = true;
    }

    closeCreateProductModal(): void {
        this.createProductModalOpen = false;
        this.createPickerRows = [];
    }

    onCreatePickerConfirm(selection: ProductPickerSelection[]): void {
        let added = 0;
        for (const { id, quantity } of selection) {
            const product = this.findProduct(id);
            if (!product) {
                continue;
            }
            const maxAllowed = this.createStockByProductId.get(product.id)?.availableQuantity ?? 0;
            if (this.upsertItem(this.draftItems, product, quantity, maxAllowed)) {
                added += 1;
            }
        }
        if (added > 0) {
            this.closeCreateProductModal();
        }
    }

handleEditProductInput(query: string): void {
    this.editProductQuery = query;
    this.showEditProductResults = true;
    this.editLineForm.patchValue({ productId: '' });
}

selectEditProduct(product: ProductResponse): void {
    this.editProductQuery = this.productLabel(product);
    this.editLineForm.patchValue({ productId: product.id });
    this.showEditProductResults = false;
}

removeDraftItem(productId: string): void {
    this.draftItems = this.draftItems.filter(item => item.product.id !== productId);
}

removeEditItem(productId: string): void {
    this.editItems = this.editItems.filter(item => item.product.id !== productId);
}

async createSale(): Promise<void> {
    if (!this.isCreateConfigComplete) {
    this.activeCreateStage = 'config';
} else if (!this.isCreateProductsComplete) {
    this.activeCreateStage = 'products';
}

    if(this.lineForm.get('branchId')?.invalid || this.lineForm.get('sourceChannel')?.invalid || this.draftItems.length === 0) {
    this.lineForm.markAllAsTouched();
    if (this.lineForm.get('sourceChannel')?.invalid) {
        this.toast.error('Seleccioná el canal de origen de la venta.');
    }
    return;
}

// El back tambien lo frena (400 Sales.Discount.ExceedsLimit); aca se avisa antes de mandar.
const discountIssue = saleDiscountIssue(this.createDiscount.percent, this.maxRetailDiscountPercent);
if (discountIssue) {
    this.activeCreateStage = 'payment';
    this.toast.error(discountIssue);
    return;
}

if (!await this.validatePaymentState(this.lineForm, this.draftTotal, this.createPaymentState, 'crear')) {
    return;
}

// Si el vendedor pidio factura se corta antes de crear la venta: si no, queda guardada con la
// factura rechazada. Con facturacion automatica no se bloquea (el back tampoco): el aviso ya
// esta a la vista y la factura queda rechazada con el motivo, para reintentar desde la venta.
const invoicingIssue = this.createInvoicingRequested ? this.createInvoicingIssue : null;
if (invoicingIssue) {
    this.activeCreateStage = 'payment';
    this.toast.error(invoicingIssue);
    return;
}

this.saving = true;
const request = this.buildRequest(this.lineForm, this.draftItems, this.createPaymentState, this.createCustomerId, this.createAutoSurcharge);
this.saleService.createSale({ ...request, clientRequestId: this.createAttempt.idFor(request) }).subscribe({
    next: (response) => {
        this.createAttempt.complete();
        this.notifySaleCreated(response);
        if ((response?.changeAmount ?? 0) > 0) {
            this.toast.show(`Vuelto a entregar: $${response.changeAmount!.toFixed(2)}`, 'info');
        }
        const branchId = this.lineForm.get('branchId')?.value ?? '';
        this.draftItems = [];
        this.lineForm.patchValue({ productId: '', quantity: 1, idSaleStatus: 1, hasDelivery: false, cashDrawerId: '', sourceChannel: null, deliveryAddress: '', contactPhone: '', notes: '', requestInvoicing: false, invoiceLetter: InvoiceLetter.B });
        this.invoiceLetterTouched = false;
        this.createPaymentState = createEmptySalePaymentDraftState();
        this.createDiscount = emptySaleDiscountDraft();
        this.createProductModalOpen = false;
        this.createPickerRows = [];
        this.createCustomerId = null;
        this.createCustomer = null;
        this.createCustomerQuery = '';
        this.createCustomerSuggestions = [];
        this.showCreateCustomerResults = false;
        this.activeCreateStage = 'config';
        this.showCreateContact = false;
        this.saving = false;
        this.currentSalesPage = 1;
        this.loadDrawers(branchId, true);
        this.loadStockForBranch(branchId, true);
        this.loadSales();
    },
    error: err => {
        this.saving = false;
        this.handleSaleChargeError(err, 'No se pudo crear la venta');
    }
});
    }

    // Centraliza el manejo de errores de caja al cobrar una venta (crear/editar/cobro rapido):
    // - sesion del dia anterior -> modal de sesion vieja
    // - sin cajon resuelto / sin sesion abierta -> modal "sin caja disponible"
    // - venta facturada a la que se le cambia el importe -> toast en castellano (el backend responde en ingles)
    // - resto -> toast con el detalle del backend
    private handleSaleChargeError(err: unknown, fallbackMessage: string): void {
        const error = (err as { error?: { errorCode?: string; detail?: string; message?: string } })?.error;
        const code = error?.errorCode ?? '';
        if (code.endsWith('CashSessionFromPreviousDay')) {
            this.showStaleCashSessionModal = true;
            return;
        }
        if (code.endsWith('CashDrawerRequired') || code.endsWith('CashSessionRequired')) {
            this.showNoCashSessionModal = true;
            return;
        }
        if (code.endsWith('InvoicedAmountChange')) {
            this.toast.error('La venta ya está facturada: para cambiar el importe, primero anulá la factura con una nota de crédito.');
            return;
        }
        this.toast.error(error?.detail || error?.message || fallbackMessage);
    }

loadSales(): void {
    this.loadingSales = true;
    const selectedStatus = this.optionalNumber(this.filterForm.get('idSaleStatus')?.value);
    const selectedChannel = this.optionalNumber(this.filterForm.get('sourceChannel')?.value);

    this.saleService.listSales({
        dateFrom: this.filterForm.get('dateFrom')?.value || undefined,
        dateTo: this.filterForm.get('dateTo')?.value || undefined,
        idSaleStatus: selectedStatus,
        includeCuentaCorriente: true
    }).subscribe({
        next: sales => {
            let filtered = sales;
            if (selectedChannel) {
                filtered = filtered.filter(sale => sale.sourceChannel === selectedChannel);
            }
            const transportStatus = this.filterForm.get('transportStatus')?.value;
            if (transportStatus === 'pending') {
                filtered = filtered.filter(sale => sale.hasDelivery && !sale.transportStatus);
            } else if (transportStatus !== '' && transportStatus !== null && transportStatus !== undefined) {
                const ts = Number(transportStatus);
                filtered = filtered.filter(sale => sale.transportStatus === ts);
            }
            // La patente identifica al vehiculo (es unica por empresa). Una asignacion cancelada (QUITAR)
            // sigue trayendo la patente, pero esa venta ya no va en el vehiculo: solo se muestra si se
            // pidieron justamente las canceladas en el filtro de transporte.
            const vehiclePlate = this.filterForm.get('vehiclePlate')?.value;
            if (vehiclePlate) {
                filtered = filtered.filter(sale =>
                    sale.vehiclePlate === vehiclePlate && (sale.transportStatus !== 4 || transportStatus === '4')
                );
            }
            const codeQuery = (this.filterForm.get('code')?.value || '').trim().toLowerCase();
            if (codeQuery) {
                filtered = filtered.filter(sale =>
                    (sale.code || '').toLowerCase().includes(codeQuery)
                );
            }
            const phoneQuery = (this.filterForm.get('phone')?.value || '').replace(/\D/g, '');
            if (phoneQuery) {
                filtered = filtered.filter(sale =>
                    (sale.customerPhone || '').replace(/\D/g, '').includes(phoneQuery) ||
                    (sale.contactPhone || '').replace(/\D/g, '').includes(phoneQuery)
                );
            }
            const invoicingStatus = this.optionalNumber(this.filterForm.get('invoicingStatus')?.value);
            if (invoicingStatus) {
                filtered = filtered.filter(sale => (sale.invoicingStatus ?? 1) === invoicingStatus);
            }
            const productId = this.filterForm.get('productId')?.value;
            if (productId) {
                filtered = filtered.filter(sale => sale.details.some(detail => detail.productId === productId));
            }
            const addressQuery = (this.filterForm.get('deliveryAddress')?.value || '').trim().toLowerCase();
            if (addressQuery) {
                filtered = filtered.filter(sale =>
                    (sale.deliveryAddress || '').toLowerCase().includes(addressQuery) ||
                    (sale.customerAddress || '').toLowerCase().includes(addressQuery)
                );
            }
            this.sales = filtered;
            this.ensureSalesPageInRange();
            this.loadingSales = false;
        },
        error: err => {
            this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudieron cargar las ventas');
            this.loadingSales = false;
        }
    });
}

beginEdit(sale: SaleResponse, presetPaid = false): void {
    if(sale.idSaleStatus !== 1) {
    this.toast.error('Solo se pueden editar ventas en espera');
    return;
}

this.editingSale = sale;
this.editMetaForm.patchValue({ branchId: sale.branchId, idSaleStatus: presetPaid ? 2 : sale.idSaleStatus, hasDelivery: sale.hasDelivery, cashDrawerId: sale.cashDrawerId ?? '', sourceChannel: sale.sourceChannel ?? null, deliveryAddress: sale.deliveryAddress ?? '', contactPhone: sale.contactPhone ?? '' });
this.editItems = sale.details
    .map(detail => {
        const product = this.findProduct(detail.productId);
        return product ? {
            product,
            quantity: detail.quantity,
            total: detail.totalAmount,
            unitPriceOverride: this.canOverridePrice ? detail.unitPrice : undefined
        } as DraftItem : null;
    })
    .filter((item): item is DraftItem => item !== null);
this.editOriginalQuantitiesByProductId = new Map(
    sale.details.map(detail => [detail.productId, detail.quantity])
);
this.editPaymentState = mapSalePaymentDraftState(sale.payments, sale.tradeIns);
const discountPercent = sale.generalDiscountPercent ?? 0;
this.editOriginalDiscountPercent = discountPercent;
this.editDiscount = { open: discountPercent > 0, percent: discountPercent, reason: sale.generalDiscountReason ?? '' };

this.loadDrawers(sale.branchId, false);
this.loadStockForBranch(sale.branchId, false);

setTimeout(() => {
    this.editSection?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
    }

cancelEdit(): void {
    if(this.savingEdit) {
    return;
}

this.editingSale = null;
this.editItems = [];
this.editDrawers = [];
this.editStockByProductId.clear();
this.editOriginalQuantitiesByProductId.clear();
this.editPaymentState = createEmptySalePaymentDraftState();
this.editDiscount = emptySaleDiscountDraft();
this.editOriginalDiscountPercent = 0;
this.editProductQuery = '';
this.showEditProductResults = false;
    }

async saveEdit(): Promise<void> {
    if(!this.editingSale || this.editItems.length === 0) {
    return;
}

// El tope rige solo para minoristas y solo si el % cambio (el back hace la misma cuenta).
const editDiscountIssue = this.editingSale.isCuentaCorriente
    ? null
    : saleDiscountIssue(this.editDiscount.percent, this.maxRetailDiscountPercent, this.editOriginalDiscountPercent);
if (editDiscountIssue) {
    this.toast.error(editDiscountIssue);
    return;
}

if (!await this.validatePaymentState(this.editMetaForm, this.editTotal, this.editPaymentState, 'editar')) {
    return;
}

this.savingEdit = true;
this.saleService.updateSale(this.editingSale.id, this.buildRequest(this.editMetaForm, this.editItems, this.editPaymentState, this.editingSale.customerId ?? null, this.editAutoSurcharge)).subscribe({
    next: (response) => {
        const shouldSuggestWhatsApp = Number(this.editMetaForm.get('idSaleStatus')?.value ?? 1) === 2;
        this.toast.success(shouldSuggestWhatsApp ? 'Venta actualizada. El WhatsApp queda disponible para envio manual.' : 'Venta actualizada');
        if ((response?.changeAmount ?? 0) > 0) {
            this.toast.show(`Vuelto a entregar: $${response.changeAmount!.toFixed(2)}`, 'info');
        }
        const branchId = this.editMetaForm.get('branchId')?.value ?? '';
        this.savingEdit = false;
        this.loadStockForBranch(branchId, false);
        this.cancelEdit();
        this.loadSales();
    },
    error: err => {
        this.savingEdit = false;
        this.handleSaleChargeError(err, 'No se pudo actualizar la venta');
    }
});
    }

markAsPaid(sale: SaleResponse): void {
    if(sale.idSaleStatus !== 1) {
    return;
}

// Las ventas de Cuenta Corriente se cobran desde la cuenta del cliente (permite imputar un cobro a
// varias ventas pendientes a la vez). El cobro rapido de aca es solo para ventas normales: aplicarlo a
// una venta CC generaba un pago fantasma que no quedaba registrado en la cuenta del cliente.
if (sale.isCuentaCorriente) {
    if (!sale.customerId) {
        this.toast.error('La venta no tiene cliente asociado; no se puede cobrar.');
        return;
    }
    this.router.navigateByUrl(`/clients-cc/customer/${sale.customerId}`);
    return;
}

this.quickPayingSaleId = sale.id;

this.cashService.listCashDrawers(sale.branchId).subscribe({
    next: drawers => {
        const drawer = drawers.find(d => d.isActive && d.hasOpenSession) ?? null;

        if (!drawer) {
            this.quickPayingSaleId = null;
            this.toast.error('No hay una caja con sesion abierta disponible para cobrar esta venta.');
            return;
        }

        {

                const existingPayments = (sale.payments ?? []).map(salePaymentRequestFrom);
                const existingTradeIns = (sale.tradeIns ?? []).map(tradeIn => ({
                    productId: tradeIn.productId,
                    quantity: tradeIn.quantity,
                    amount: roundMoney(tradeIn.amount)
                }));
                const pendingAmount = roundMoney(sale.pendingAmount ?? sale.totalAmount);

                this.saleService.updateSale(sale.id, {
                    branchId: sale.branchId,
                    customerId: sale.customerId ?? null,
                    idSaleStatus: 2,
                    hasDelivery: sale.hasDelivery,
                    cashDrawerId: drawer.id,
                    noDeliverySurchargeTotal: sale.noDeliverySurchargeTotal ?? null,
                    sourceChannel: sale.sourceChannel ?? null,
                    deliveryAddress: sale.deliveryAddress ?? null,
                    contactPhone: sale.contactPhone ?? null,
                    // El PUT toma el % como valor nuevo: sin esto, cobrar le borraba el descuento a la venta.
                    generalDiscountPercent: sale.generalDiscountPercent ?? 0,
                    generalDiscountReason: sale.generalDiscountReason ?? null,
                    payments: pendingAmount > 0
                        ? [
                            ...existingPayments,
                            {
                                idPaymentMethod: SALE_PAYMENT_METHOD_CASH,
                                amount: pendingAmount,
                                reference: null
                            }
                        ]
                        : existingPayments,
                    tradeIns: existingTradeIns,
                    details: sale.details.map(detail => ({
                        productId: detail.productId,
                        quantity: detail.quantity,
                        unitPrice: detail.quantity > 0 ? detail.totalAmount / detail.quantity : detail.unitPrice
                    }))
                }).subscribe({
                    next: () => {
                        this.quickPayingSaleId = null;
                        this.toast.success('Venta marcada como pagada. El WhatsApp queda listo para envio manual.');
                        this.loadSales();
                    },
                    error: err => {
                        this.quickPayingSaleId = null;
                        this.handleSaleChargeError(err, 'No se pudo cobrar la venta');
                    }
                });
        }
    },
    error: err => {
        this.quickPayingSaleId = null;
        this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudieron cargar las cajas');
    }
});
    }

sendSaleWhatsApp(sale: SaleResponse, event?: Event): void {
    event?.stopPropagation();

    if (!this.canSendSaleWhatsApp(sale) || this.sendingSaleWhatsAppId) {
        return;
    }

    const whatsappWindow = window.open('about:blank', '_blank');

    this.sendingSaleWhatsAppId = sale.id;
    this.saleService.sendSaleWhatsApp(sale.id).subscribe({
        next: response => {
            this.sendingSaleWhatsAppId = null;
            if (!response.launchUrl) {
                whatsappWindow?.close();
                this.toast.error('No se pudo preparar el enlace de WhatsApp.');
                return;
            }

            if (whatsappWindow) {
                try {
                    whatsappWindow.opener = null;
                } catch {
                    // Ignore browsers that prevent touching opener.
                }
                whatsappWindow.location.href = response.launchUrl;
                return;
            }

            this.toast.error('El navegador bloqueo la nueva pestania de WhatsApp.');
        },
        error: err => {
            this.sendingSaleWhatsAppId = null;
            whatsappWindow?.close();
            this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudo preparar el WhatsApp para esta venta.');
        }
    });
}

requestCancelSale(sale: SaleResponse): void {
    if (sale.idSaleStatus !== 1 && sale.idSaleStatus !== 2) {
        return;
    }

    this.cancelSaleModal = sale;
    this.cancelRefundMode = CcCancelRefundMode.Credit;
    this.cancelSaleCcPaid = 0;
    if (sale.isCuentaCorriente) {
        this.loadCancelSaleCcPaid(sale);
    }
}

/** Con cobros, el modal pregunta qué hacer con ellos, igual que la cuenta del cliente. */
get cancelSaleHasCobros(): boolean {
    return (this.cancelSaleCcPaid ?? 0) > 0;
}

get cancelSaleCheckingCobros(): boolean {
    return this.cancelSaleCcPaid === null;
}

private loadCancelSaleCcPaid(sale: SaleResponse): void {
    this.cancelSaleCcPaid = null;
    this.saleService.getSaleById(sale.id).subscribe({
        next: detail => {
            if (this.cancelSaleModal?.id === sale.id) {
                this.cancelSaleCcPaid = detail.ccPaidTotal;
            }
        },
        error: err => {
            if (this.cancelSaleModal?.id === sale.id) {
                this.cancelSaleModal = null;
                this.cancelSaleCcPaid = 0;
            }
            this.toast.error(extractApiError(err, 'No se pudo consultar lo cobrado de la venta.'));
        }
    });
}

closeCancelSaleModal(): void {
    if (this.cancelingSaleId) {
        return;
    }

    this.cancelSaleModal = null;
}

confirmCancelSale(): void {
    if (!this.cancelSaleModal || this.cancelSaleCheckingCobros) {
        return;
    }

    // Solo manda el modo si hay cobros que resolver.
    const refundMode = this.cancelSaleHasCobros ? this.cancelRefundMode : undefined;
    this.cancelSale(this.cancelSaleModal, refundMode, false, false);
}

/**
 * El back no anula hasta tener cada confirmacion que le falta, y responde una por vez: si la venta tiene notas de
 * credito vigentes, el usuario ve cuales se anulan con ella; si la factura salio a otro receptor que el de la ficha,
 * ve los dos CUIT. Cada reintento conserva lo ya confirmado, tambien el destino de lo cobrado elegido en el modal.
 */
private cancelSale(
    sale: SaleResponse,
    refundMode: CcCancelRefundMode | undefined,
    confirmInvoiceReceiver: boolean,
    cancelLinkedCreditNotes: boolean
): void {
    this.cancelingSaleId = sale.id;
    this.saleService.cancelSale(sale.id, refundMode, confirmInvoiceReceiver, cancelLinkedCreditNotes).subscribe({
        next: () => {
            this.cancelingSaleId = null;
            this.cancelSaleModal = null;
            this.fiscalReceiversBySaleId.delete(sale.id);
            this.toast.success('Venta anulada');
            this.loadSales();
        },
        error: async err => {
            this.cancelingSaleId = null;
            if (!cancelLinkedCreditNotes && hasActiveLinkedCreditNotes(err)) {
                this.cancelSaleModal = null;
                const confirmed = await this.confirmation.confirm(
                    linkedCreditNotesConfirmation(err, 'Anular la venta y sus notas de crédito'));
                if (confirmed) this.cancelSale(sale, refundMode, confirmInvoiceReceiver, true);
                return;
            }
            if (!confirmInvoiceReceiver && isInvoiceReceiverChanged(err)) {
                this.cancelSaleModal = null;
                this.askInvoiceReceiver(sale, 'cancel', () => this.cancelSale(sale, refundMode, true, cancelLinkedCreditNotes));
                return;
            }
            // La venta tiene cobros que el modal no conocia (se registraron con el modal abierto): en vez de un
            // toast sin salida, se vuelve a consultar y el modal pregunta que hacer con ellos.
            if (refundMode === undefined && err?.error?.errorCode === REFUND_MODE_REQUIRED) {
                this.cancelSaleModal = sale;
                this.loadCancelSaleCcPaid(sale);
                return;
            }
            this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudo anular la venta');
        }
    });
}

/** Muestra a quien se emitio la factura contra la ficha actual y sigue solo si el usuario confirma. */
private askInvoiceReceiver(sale: SaleResponse, action: CreditNoteAction, proceed: () => void): void {
    this.saleService.getFiscalReceivers(sale.id).subscribe({
        next: async receivers => {
            if (!receivers.available || !receivers.invoice) {
                this.toast.error(receivers.unavailableReason ?? 'No se pudo consultar a quién se emitió la factura.');
                return;
            }

            if (await this.confirmation.confirm(creditNoteReceiverConfirmation(receivers, action))) {
                proceed();
            }
        },
        error: err => this.toast.error(err?.error?.detail ?? 'No se pudo consultar a quién se emitió la factura.')
    });
}

openTransport(sale: SaleResponse): void {
    if(!sale.hasDelivery) {
    this.toast.error('Esta venta no esta marcada para envio.');
    return;
}

this.transportingSale = sale;
this.currentTransport = null;
this.transportForm.reset({ driverEmployeeId: '', vehicleId: '', notes: '' });

if (!sale.transportAssignmentId) {
    return;
}

this.saleService.getTransport(sale.id).subscribe({
    next: transport => {
        this.currentTransport = transport;
        this.transportForm.patchValue({
            driverEmployeeId: transport.driverEmployeeId,
            vehicleId: transport.vehicleId,
            notes: transport.notes || ''
        });
    },
    error: err => this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudo cargar el detalle del transporte')
});
    }

closeTransport(): void {
    this.transportingSale = null;
    this.currentTransport = null;
}

saveTransport(): void {
    if(!this.transportingSale || this.transportForm.invalid) {
    this.transportForm.markAllAsTouched();
    return;
}

const raw = this.transportForm.getRawValue();
const request = {
    driverEmployeeId: raw.driverEmployeeId,
    vehicleId: raw.vehicleId,
    notes: raw.notes || null
};

const source = this.currentTransport
    ? this.saleService.updateTransport(this.transportingSale.id, request)
    : this.saleService.createTransport(this.transportingSale.id, request);

source.subscribe({
    next: transport => {
        this.currentTransport = transport;
        this.toast.success('Transporte guardado');
        this.loadSales();
    },
    error: err => this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudo guardar el transporte')
});
    }

setTransportStatus(status: number): void {
    if(!this.transportingSale || !this.currentTransport) {
    return;
}

this.saleService.updateTransportStatus(this.transportingSale.id, status).subscribe({
    next: transport => {
        this.currentTransport = transport;
        this.toast.success('Transporte actualizado');
        this.loadSales();
    },
    error: err => this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudo actualizar el estado del transporte')
});
    }

removeTransport(): void {
    if(!this.transportingSale || !this.currentTransport) {
    return;
}

this.saleService.deleteTransport(this.transportingSale.id).subscribe({
    next: () => {
        this.currentTransport = null;
        this.transportForm.reset({ driverEmployeeId: '', vehicleId: '', notes: '' });
        this.toast.success('Transporte quitado');
        this.loadSales();
    },
    error: err => this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudo quitar el transporte')
});
    }

deleteSale(sale: SaleResponse): void {
    if(sale.idSaleStatus !== 3) {
    return;
}

this.deletingSaleId = sale.id;
this.saleService.deleteSale(sale.id).subscribe({
    next: () => {
        this.sales = this.sales.filter(item => item.id !== sale.id);
        this.ensureSalesPageInRange();
        this.deletingSaleId = null;
        this.toast.success('Venta eliminada');
    },
    error: err => {
        this.deletingSaleId = null;
        this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudo eliminar la venta');
    }
});
    }

openCustomerInfo(sale: SaleResponse): void {
    if(!sale.customerFullName) {
    return;
}

this.infoModal = {
    title: 'Cliente',
    rows: [
        { label: 'Nombre', value: sale.customerFullName },
        { label: 'Documento', value: sale.customerDocument || '-' },
        { label: 'CUIT', value: sale.customerTaxId || '-' },
        { label: 'Sucursal', value: this.branchName(sale.branchId) }
    ]
};
    }

openDriverInfo(sale: SaleResponse): void {
    if(!sale.driverFullName) {
    return;
}

this.infoModal = {
    title: 'Conductor',
    rows: [
        { label: 'Nombre', value: sale.driverFullName },
        { label: 'Transporte', value: this.transportStatusLabel(sale.transportStatus, sale.transportStatusName) },
        { label: 'Vehiculo', value: sale.vehiclePlate || '-' },
        { label: 'Entrega', value: sale.hasDelivery ? 'Si' : 'No' }
    ]
};
    }

openVehicleInfo(sale: SaleResponse): void {
    if(!sale.vehiclePlate) {
    return;
}

this.infoModal = {
    title: 'Vehiculo',
    rows: [
        { label: 'Patente', value: sale.vehiclePlate },
        { label: 'Conductor', value: sale.driverFullName || '-' },
        { label: 'Transporte', value: this.transportStatusLabel(sale.transportStatus, sale.transportStatusName) },
        { label: 'Sucursal', value: this.branchName(sale.branchId) }
    ]
};
    }

closeInfoModal(): void {
    this.infoModal = null;
}

toggleSaleDetails(saleId: string): void {
    this.expandedSaleId = this.expandedSaleId === saleId ? null : saleId;

    if(this.expandedSaleId === saleId && !this.detailPageBySaleId.has(saleId)) {
    this.detailPageBySaleId.set(saleId, 1);
}

    if (this.expandedSaleId === saleId) {
        this.loadFiscalReceivers(saleId);
    }
    }

isSaleExpanded(saleId: string): boolean {
    return this.expandedSaleId === saleId;
}

saleDetailPage(saleId: string): number {
    return this.detailPageBySaleId.get(saleId) ?? 1;
}

totalSaleDetailPages(sale: SaleResponse): number {
    return Math.max(1, Math.ceil(sale.details.length / this.detailPageSize));
}

pagedSaleDetails(sale: SaleResponse): SaleDetailResponse[] {
    const page = this.saleDetailPage(sale.id);
    const start = (page - 1) * this.detailPageSize;
    return sale.details.slice(start, start + this.detailPageSize);
}

changeSaleDetailPage(saleId: string, delta: number): void {
    const sale = this.sales.find(item => item.id === saleId);
    if(!sale) {
        return;
    }

        const current = this.saleDetailPage(saleId);
    const next = Math.max(1, Math.min(this.totalSaleDetailPages(sale), current + delta));
    this.detailPageBySaleId.set(saleId, next);
}

exportSaleExcel(sale: SaleResponse): void {
    if(sale.details.length === 0) {
    this.toast.error('La venta no tiene items para exportar.');
    return;
}

const rows = sale.details.map(detail => ({
    Venta: sale.id,
    Fecha: new Date(sale.createdAt).toLocaleString(),
    Sucursal: this.branchName(sale.branchId),
    Cliente: sale.customerFullName || '-',
    'Metodo de pago': this.salePaymentMethodSummary(sale),
    Producto: `${detail.productBrand} / ${detail.productName}`,
    Cantidad: detail.quantity,
    Unitario: detail.unitPrice.toFixed(2),
    Total: detail.totalAmount.toFixed(2)
}));

const worksheet = XLSX.utils.json_to_sheet(rows);
const workbook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(workbook, worksheet, 'Venta');
XLSX.writeFile(workbook, `venta-${sale.createdAt.slice(0, 10)}.xlsx`, { compression: true });
    }

exportSalePdf(sale: SaleResponse): void {
    this.generateRemito(sale, true);
    }

exportRemitoTraslado(sale: SaleResponse): void {
    this.generateRemito(sale, false);
    }

private async generateRemito(sale: SaleResponse, incluirImportes: boolean): Promise<void> {
    if (sale.details.length === 0) {
        this.toast.error('La venta no tiene items para exportar.');
        return;
    }

    await this.remitoPdf.generate(
        {
            id: sale.id,
            code: sale.code ?? null,
            createdAt: sale.createdAt,
            customerFullName: sale.customerFullName,
            customerDocument: sale.customerDocument,
            customerTaxId: sale.customerTaxId,
            customerAddress: sale.customerAddress,
            customerPhone: sale.customerPhone,
            deliveryAddress: sale.deliveryAddress,
            contactPhone: sale.contactPhone,
            hasDelivery: sale.hasDelivery,
            totalAmount: sale.totalAmount,
            details: sale.details.map(d => ({
                productBrand: d.productBrand,
                productName: d.productName,
                quantity: d.quantity,
                unitPrice: d.unitPrice,
                totalAmount: d.totalAmount
            })),
            tradeIns: (sale.tradeIns ?? []).map(t => ({
                productBrand: '',
                productName: t.productName ?? '',
                quantity: t.quantity,
                amount: t.amount
            }))
        },
        {
            branchName: this.branchName(sale.branchId),
            statusLabel: this.saleStatusLabel(sale),
            paymentSummary: this.salePaymentMethodSummary(sale),
            coveredAmount: this.saleCoveredAmount(sale)
        },
        incluirImportes
    );
    }

branchName(branchId: string): string {
    return this.branches.find(branch => branch.id === branchId)?.name ?? 'Sin sucursal';
}

saleStatusLabel(sale: SaleResponse): string {
    switch (sale.idSaleStatus) {
        case 1:
            return 'En espera';
        case 2:
            return 'Pagada';
        case 3:
            return 'Cancelada';
        default:
            return sale.saleStatus;
    }
}

saleStatusChipClass(sale: SaleResponse): string {
    switch (sale.idSaleStatus) {
        case 1:
            return 'chip--sale-pending';
        case 2:
            return 'chip--sale-paid';
        case 3:
            return 'chip--sale-cancelled';
        default:
            return 'chip--neutral';
    }
}

transportStatusLabel(status ?: number | null, fallback ?: string | null): string {
    switch (status) {
        case 1:
            return 'Asignado';
        case 2:
            return 'En tránsito';
        case 3:
            return 'Entregado';
        case 4:
            return 'Cancelado';
        default:
            return fallback ?? '-';
    }
}

transportStatusChipLabel(sale: SaleResponse): string {
    if (!sale.hasDelivery) {
        return 'No aplica';
    }

    if (!sale.transportAssignmentId) {
        // Transport was removed via QUITAR (Cancelled) but assignment ID was cleared from the sale.
        // Show Cancelado so the chip reflects the actual transport history instead of "Pendiente"
        // (which would imply no transport was ever assigned).
        if (sale.transportStatus === 4) {
            return 'Cancelado';
        }
        return 'Pendiente';
    }

    return this.transportStatusLabel(sale.transportStatus, sale.transportStatusName);
}

transportStatusChipClass(sale: SaleResponse): string {
    if (!sale.hasDelivery) {
        return 'chip--transport-na';
    }

    if (!sale.transportAssignmentId) {
        if (sale.transportStatus === 4) {
            return 'chip--transport-cancelled';
        }
        return 'chip--transport-pending';
    }

    switch (sale.transportStatus) {
        case 1:
            return 'chip--transport-assigned';
        case 2:
            return 'chip--transport-transit';
        case 3:
            return 'chip--transport-delivered';
        case 4:
            return 'chip--transport-cancelled';
        default:
            return 'chip--neutral';
    }
}

salePaymentMethodSummary(sale: SaleResponse): string {
    return paymentMethodSummary(sale.payments, sale.tradeIns);
}

/** Método(s) de pago para mostrar en la fila de gestión: CC muestra "Cuenta corriente". */
salePaymentBadge(sale: SaleResponse): string {
    if (sale.isCuentaCorriente) {
        return 'Cuenta corriente';
    }
    return this.salePaymentMethodSummary(sale);
}

salePaymentDetailSummary(sale: SaleResponse): string {
    const parts: string[] = [];
    for (const p of (sale.payments ?? []).filter(p => Number(p.amount) > 0)) {
        const name = p.paymentMethodName?.trim() || SALE_PAYMENT_METHODS.find(m => m.id === Number(p.idPaymentMethod))?.label || 'Otros';
        const formatted = '$' + Number(p.amount).toLocaleString('es-AR', { maximumFractionDigits: 0 });
        parts.push(`${name}: ${formatted}`);
    }
    for (const t of (sale.tradeIns ?? []).filter(t => Number(t.amount) > 0)) {
        const formatted = '$' + Number(t.amount).toLocaleString('es-AR', { maximumFractionDigits: 0 });
        parts.push(`Canje: ${formatted}`);
    }
    return parts.length > 0 ? parts.join(' | ') : 'Sin pagos';
}

salePaymentBreakdown(sale: SaleResponse): Array<{ method: string; amount: string }> {
    const summary = this.salePaymentDetailSummary(sale);
    if (summary === 'Sin pagos') {
        return [];
    }

    return summary
        .split(' | ')
        .map(part => {
            const separatorIndex = part.lastIndexOf(': ');
            return separatorIndex >= 0
                ? {
                    method: part.slice(0, separatorIndex),
                    amount: part.slice(separatorIndex + 2)
                }
                : { method: part, amount: '' };
        });
}

saleHasCombinedPayments(sale: SaleResponse): boolean {
    return !sale.isCuentaCorriente && this.salePaymentBreakdown(sale).length > 1;
}

salePaymentRefs(sale: SaleResponse): string {
    return (sale.payments ?? [])
        .map(p => p.reference?.trim() ?? '')
        .filter(r => r.length > 0)
        .join(' · ');
}

saleCoveredAmount(sale: SaleResponse): number {
    return roundMoney(
        (sale.payments ?? []).reduce((sum, item) => sum + Number(item.amount || 0), 0)
        + (sale.tradeIns ?? []).reduce((sum, item) => sum + Number(item.amount || 0), 0)
    );
}

trackByItem(_: number, item: DraftItem): string {
    return item.product.id;
}

trackBySale(_: number, sale: SaleResponse): string {
    return sale.id;
}

/** Barra de filtros (presentación): "Más filtros" abierto o cerrado. */
salesMoreFiltersOpen = false;

private get saleChipDefs(): ReportChipDef[] {
    return [
        { key: 'invoicingStatus', label: 'Facturación', options: this.invoicingFilterOptions, empty: '' },
        { key: 'productId', label: 'Producto', options: this.productFilterOptions, empty: '' },
        { key: 'transportStatus', label: 'Transporte', options: this.transportStatusOptions, empty: '' },
        { key: 'vehiclePlate', label: 'Vehículo', options: this.vehicleFilterOptions, empty: '' },
        { key: 'phone', label: 'Teléfono', empty: '' },
        { key: 'deliveryAddress', label: 'Dirección', empty: '' }
    ];
}

/** Etiquetas de los filtros de "Más filtros" que están activos. */
get saleFilterChips(): ReportChip[] {
    return reportChips(this.filterForm, this.saleChipDefs);
}

removeSaleFilterChip(key: string): void {
    clearReportFilter(this.filterForm, this.saleChipDefs, key);
    this.applySaleFilters();
}

applySaleFilters(): void {
    this.currentSalesPage = 1;
    this.loadSales();
}

clearSaleFilters(): void {
    const today = localDateString();
    this.filterForm.reset({ dateFrom: today, dateTo: '', idSaleStatus: '', sourceChannel: '', transportStatus: '', vehiclePlate: '', code: '', phone: '', deliveryAddress: '', invoicingStatus: '', productId: '' });
    this.currentSalesPage = 1;
    this.loadSales();
}

goToSalesPage(page: number): void {
    if(page < 1 || page > this.totalSalesPages || page === this.currentSalesPage) {
    return;
}

this.currentSalesPage = page;
    }

changeSalesPageSize(rawPageSize: string): void {
    const parsedPageSize = Number(rawPageSize);

    if(!Number.isFinite(parsedPageSize) || parsedPageSize <= 0 || parsedPageSize === this.salesPageSize) {
    return;
}

this.salesPageSize = parsedPageSize;
this.currentSalesPage = 1;
    }

/** Atajos del mostrador: F2 busca producto, F9 confirma la venta. */
@HostListener('document:keydown', ['$event'])
handleSellShortcuts(event: KeyboardEvent): void {
    if (this.activeMode !== 'sell' || event.defaultPrevented) return;
    if (event.key === 'F2') {
        if (this.createProductModalOpen || !this.auth.hasPermission(this.permissionCodes.salesCreate)) return;
        event.preventDefault();
        this.openCreateProductModal();
        return;
    }
    if (event.key === 'F9') {
        if (this.createProductModalOpen || this.saving || this.draftItems.length === 0) return;
        event.preventDefault();
        this.createSale();
    }
}

@HostListener('document:click', ['$event'])
handleDocumentClick(event: MouseEvent): void {
    const target = event.target as Node | null;

    if(this.showEditProductResults && this.editProductPicker && target && !this.editProductPicker.nativeElement.contains(target)) {
    this.showEditProductResults = false;
}

    if (this.showCreateCustomerResults) {
        this.showCreateCustomerResults = false;
    }
    }

    private loadProducts(): void {
    this.loadingProducts = true;
    this.productService.listProducts().subscribe({
        next: products => {
            this.products = [...products].sort((left, right) => this.productLabel(left).localeCompare(this.productLabel(right)));
            this.productFilterOptions = this.products.map(product => ({ value: product.id, label: this.productLabel(product) }));
            this.loadingProducts = false;
        },
        error: err => {
            this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudieron cargar los productos');
            this.loadingProducts = false;
        }
    });
}

    private loadWhatsAppConfig(): void {
    this.companyService.getCurrentCompany().subscribe({
        next: company => {
            this.whatsAppEnabled = Boolean(company.isWhatsAppEnabled ?? company.whatsAppEnabled);
            this.whatsAppPhoneNumber = company.whatsAppSenderPhone ?? company.whatsAppPhoneNumber ?? null;
            this.defaultNoDeliverySurcharge = company.defaultNoDeliverySurcharge ?? 0;
            this.maxRetailDiscountPercent = company.maxRetailDiscountPercent ?? 0;
            this.companyAutomaticInvoicing = Boolean(company.automaticInvoicing);
        }
    });
}

    private loadBranches(): void {
    this.branchService.listBranches().subscribe({
        next: branches => {
            this.branches = branches;

            if (!this.lineForm.get('branchId')?.value && branches.length > 0) {
                this.lineForm.patchValue({ branchId: branches[0].id });
                this.handleCreateBranchChange();
            }
        },
        error: err => this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudieron cargar las sucursales')
    });
}

    private loadDrivers(): void {
    this.employeeService.listDrivers().subscribe({
        next: drivers => this.drivers = drivers.filter(driver => driver.isActive && !driver.isLicenseExpired),
        error: err => this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudieron cargar los conductores')
    });
}

    private loadVehicles(): void {
    this.vehicleService.listVehicles().subscribe({
        next: vehicles => {
            this.vehicles = vehicles;
            this.vehicleFilterOptions = [...vehicles]
                .sort((left, right) => left.plate.localeCompare(right.plate))
                .map(vehicle => ({ value: vehicle.plate, label: vehicle.model ? `${vehicle.plate} · ${vehicle.model}` : vehicle.plate }));
        },
        error: err => this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudieron cargar los vehiculos')
    });
}

    private loadDrawers(branchId: string, isCreate: boolean): void {
    if(!branchId) {
        if (isCreate) {
            this.createDrawers = [];
        } else {
            this.editDrawers = [];
        }
        return;
    }

        this.cashService.listCashDrawers(branchId).subscribe({
        next: drawers => {
            const assignedId = this.auth.currentUser?.assignedCashDrawerId ?? null;
            const canViewAllDrawers = this.auth.hasPermission(PermissionCodes.cashDrawerViewAll);
            const target = drawers
                .filter(d => d.isActive && d.hasOpenSession)
                .filter(d => canViewAllDrawers || !assignedId || d.id === assignedId);
            if (isCreate) {
                this.createDrawers = target;
                if (target.length === 1) {
                    this.setCreateCashDrawerId(target[0].id);
                } else if (assignedId && target.some(d => d.id === assignedId)) {
                    this.setCreateCashDrawerId(assignedId);
                }
            } else {
                this.editDrawers = target;
                if (target.length === 1) {
                    this.setEditCashDrawerId(target[0].id);
                } else if (assignedId && target.some(d => d.id === assignedId)) {
                    this.setEditCashDrawerId(assignedId);
                }
            }
        },
        error: err => this.toast.error(err?.error?.detail || err?.error?.message || 'No se pudieron cargar las cajas')
    });
}

    private loadStockForBranch(branchId: string, isCreate: boolean): void {
    const target = isCreate ? this.createStockByProductId : this.editStockByProductId;
    target.clear();

    if(!branchId) {
        return;
    }

        this.stockService.listBranchStock(branchId).subscribe({
        next: items => {
            for (const item of items) {
                target.set(item.productId, item);
            }
        },
        error: () => target.clear()
    });
}

    private addItem(form: FormGroup, target: DraftItem[]): void {
    const product = this.findProduct(form.get('productId')?.value);

    if(!product || form.get('productId')?.invalid || form.get('quantity')?.invalid) {
    form.markAllAsTouched();
    return;
}

const quantity = Number(form.get('quantity')?.value ?? 0);
const createAvailable = this.createStockByProductId.get(product.id)?.availableQuantity ?? 0;
const editAvailable = this.editStockByProductId.get(product.id)?.availableQuantity ?? 0;
const originalReserved = this.editOriginalQuantitiesByProductId.get(product.id) ?? 0;
const maxAllowed = form === this.lineForm
    ? createAvailable
    : editAvailable + originalReserved;
if (!this.upsertItem(target, product, quantity, maxAllowed)) {
    return;
}

form.patchValue({ productId: '', quantity: 1 });

if (form === this.editLineForm) {
    this.editProductQuery = '';
    this.showEditProductResults = false;
}
    }

    private upsertItem(target: DraftItem[], product: ProductResponse, quantity: number, maxAllowed: number): boolean {
    if (!Number.isFinite(quantity) || quantity <= 0) {
        return false;
    }

    const existing = target.find(item => item.product.id === product.id);
    const nextQuantity = (existing?.quantity ?? 0) + Math.floor(quantity);

    if (nextQuantity > maxAllowed) {
        this.toast.error(`No hay stock suficiente para ${product.brand} / ${product.name}. Disponible: ${Math.max(maxAllowed, 0)}.`);
        return false;
    }

    const unitPrice = this.branchUnitPrice(product, target);
    if (existing) {
        existing.quantity = nextQuantity;
        existing.total = existing.quantity * unitPrice;
    } else {
        target.unshift({ product, quantity: Math.floor(quantity), total: unitPrice * Math.floor(quantity) });
    }

    return true;
}

    // Precio unitario del carrito: usa el precio efectivo de la sucursal (override) si existe, sino el global.
    private branchUnitPrice(product: ProductResponse, target: DraftItem[]): number {
    const stockMap = target === this.draftItems ? this.createStockByProductId : this.editStockByProductId;
    return stockMap.get(product.id)?.effectivePrice ?? productPublicPrice(product);
}

    get canOverridePrice(): boolean {
        return this.auth.hasPermission(PermissionCodes.salesPriceOverride);
    }

    // ---------------- Facturacion electronica ----------------

    /** Las observaciones se corrigen con la venta en cualquier estado salvo anulada (no son dato fiscal). */
    canEditSaleNotes(sale: SaleResponse): boolean {
        return this.auth.hasPermission(PermissionCodes.salesUpdate) && sale.idSaleStatus !== 3;
    }

    get canInvoice(): boolean {
        return this.auth.hasPermission(PermissionCodes.salesInvoice);
    }

    /** Config efectiva de la sucursal elegida: la sucursal manda si definio un valor, si no hereda. */
    get automaticInvoicingForSelectedBranch(): boolean {
        const branchId = this.lineForm.get('branchId')?.value;
        const branch = this.branches.find(b => b.id === branchId);
        return branch?.automaticInvoicing ?? this.companyAutomaticInvoicing;
    }

    /** Sin punto de venta la sucursal no puede facturar: se avisa antes de vender. */
    get selectedBranchMissingPointOfSale(): boolean {
        const branchId = this.lineForm.get('branchId')?.value;
        const branch = this.branches.find(b => b.id === branchId);
        return !!branch && !branch.fiscalPointOfSaleNumber;
    }

    /**
     * El check solo aparece cuando la facturacion NO es automatica: si ya factura sola,
     * pedirle al usuario que lo tilde seria mentirle sobre lo que hace el sistema.
     */
    get showInvoicingCheck(): boolean {
        return this.canInvoice && !this.automaticInvoicingForSelectedBranch;
    }

    /** "Factura B" a partir del tipo de comprobante; sin tipo (datos viejos) queda "Factura". */
    private invoiceKindLabel(sale: SaleResponse): string {
        return fiscalDocumentLabel(sale.fiscalDocumentType);
    }

    /** Linea corta debajo del estado de la venta. El detalle completo va en el tooltip y en la barra. */
    invoicingRowLabel(sale: SaleResponse): string {
        switch (sale.invoicingStatus ?? 1) {
            case 2: return 'Factura en trámite';
            case 3: return this.invoiceKindLabel(sale);
            case 4: return 'Factura rechazada';
            case 5: return `${this.invoiceKindLabel(sale)} · anulada`;
            default: return 'Sin facturar';
        }
    }

    /** "Factura A 00001-00000008": el comprobante que descarga el menu de documentos. */
    invoiceDocumentLabel(sale: SaleResponse): string {
        const number = fiscalNumberLabel(sale.fiscalPointOfSale, sale.fiscalNumber);
        return number ? `${this.invoiceKindLabel(sale)} ${number}` : this.invoiceKindLabel(sale);
    }

    /** Una sola linea con todo lo que hay que saber de la factura de la venta. */
    invoicingSummary(sale: SaleResponse): string {
        const number = fiscalNumberLabel(sale.fiscalPointOfSale, sale.fiscalNumber);
        const invoice = number ? `${this.invoiceKindLabel(sale)} ${number}` : this.invoiceKindLabel(sale);
        switch (sale.invoicingStatus ?? 1) {
            case 2: return 'Factura en trámite';
            case 3: return invoice;
            case 4: return 'Factura rechazada';
            case 5: return `${invoice} · anulada con nota de crédito`;
            default: return 'Sin facturar';
        }
    }

    /**
     * Recargo de tarjeta cobrado que la factura vigente no incluye (se facturo en espera y se cobro despues en
     * cuotas). 0 sin factura vigente: al anularla, la proxima ya lo incluye.
     */
    uninvoicedCardSurcharge(sale: SaleResponse): number {
        return sale.invoicingStatus === SALE_INVOICING_STATUS.invoiced ? roundMoney(sale.uninvoicedCardSurcharge ?? 0) : 0;
    }

    /** Solo el color del texto: verde vigente, ambar en tramite, rojo rechazada, violeta anulada, gris sin facturar. */
    invoicingToneClass(sale: SaleResponse): string {
        switch (sale.invoicingStatus ?? 1) {
            case 2: return 'sale-invoicing--progress';
            case 3: return 'sale-invoicing--done';
            case 4: return 'sale-invoicing--rejected';
            case 5: return 'sale-invoicing--voided';
            default: return 'sale-invoicing--muted';
        }
    }

    /**
     * Se puede disparar la accion de facturacion: emitir, reintentar tras un rechazo, o reconciliar
     * un tramite en curso. Incluye InProgress a proposito: si el callback nunca llego, esta es la
     * unica salida y ocultar el boton dejaba la venta trabada.
     */
    canTriggerInvoicing(sale: SaleResponse): boolean {
        const status = sale.invoicingStatus ?? 1;
        return this.canInvoice && sale.idSaleStatus !== 3 && (status === 1 || status === 2 || status === 4);
    }

    /**
     * Con un tramite en curso la accion NO emite nada: re-envia el mismo pedido y trae el estado
     * real del servicio. Llamarla "Facturar" ahi seria mentir sobre lo que hace.
     */
    invoiceActionLabel(sale: SaleResponse): string {
        return (sale.invoicingStatus ?? 1) === 2 ? 'Consultar estado' : 'Facturar';
    }

    invoiceActionBusyLabel(sale: SaleResponse): string {
        return (sale.invoicingStatus ?? 1) === 2 ? 'Consultando...' : 'Emitiendo...';
    }

    canDownloadInvoice(sale: SaleResponse): boolean {
        return canDownloadSaleInvoice(sale.invoicingStatus);
    }

    // ---------- Facturar despues del alta: popup para elegir A o B ----------

    invoiceModalSale: SaleResponse | null = null;
    invoiceModalCustomer: CustomerResponse | null = null;
    invoiceModalLoading = false;
    invoiceModalLetter: InvoiceLetter = InvoiceLetter.B;
    /** Motivo que devolvio el back al rechazar la letra; se muestra en el popup, no en un toast. */
    invoiceModalError: string | null = null;
    /** Datos fiscales editables del cliente: si faltan, se completan ahi mismo y se guardan antes de emitir. */
    invoiceModalIvaCondition: number | null = null;
    invoiceModalTaxId = '';
    invoiceModalSavingCustomer = false;
    private invoiceModalLetterTouched = false;

    /**
     * "Facturar" abre el popup para elegir la letra. "Consultar estado" (tramite abierto) va directo:
     * re-envia el pedido que ya salio, no hay letra que elegir.
     */
    invoiceSale(sale: SaleResponse): void {
        if (!this.canTriggerInvoicing(sale) || this.invoicingSaleId) {
            return;
        }
        if ((sale.invoicingStatus ?? 1) === 2) {
            this.submitInvoice(sale);
            return;
        }

        this.invoiceModalSale = sale;
        this.invoiceModalCustomer = null;
        this.invoiceModalError = null;
        this.invoiceModalLetter = InvoiceLetter.B;
        this.invoiceModalIvaCondition = null;
        this.invoiceModalTaxId = '';
        this.invoiceModalLetterTouched = false;
        if (!sale.customerId) {
            return;
        }
        this.invoiceModalLoading = true;
        this.customerService.getCustomerById(sale.customerId).subscribe({
            next: customer => {
                this.invoiceModalLoading = false;
                this.invoiceModalCustomer = customer;
                this.invoiceModalIvaCondition = customer.ivaCondition ?? null;
                this.invoiceModalTaxId = customer.taxId ?? '';
                this.invoiceModalLetter = suggestedInvoiceLetter(customer);
            },
            error: () => {
                this.invoiceModalLoading = false;
                this.invoiceModalError = 'No se pudieron leer los datos del cliente. Cerrá y volvé a intentar.';
            }
        });
    }

    closeInvoiceModal(): void {
        if (this.invoicingSaleId || this.invoiceModalSavingCustomer) {
            return;
        }
        this.invoiceModalSale = null;
        this.invoiceModalCustomer = null;
        this.invoiceModalError = null;
    }

    setInvoiceModalLetter(letter: InvoiceLetter): void {
        this.invoiceModalLetterTouched = true;
        this.invoiceModalLetter = letter;
        this.invoiceModalError = null;
    }

    /** Cambiar la condicion re-sugiere la letra, salvo que el usuario ya la haya elegido a mano. */
    setInvoiceModalIvaCondition(condition: number | null): void {
        this.invoiceModalIvaCondition = condition;
        this.invoiceModalError = null;
        if (!this.invoiceModalLetterTouched) {
            this.invoiceModalLetter = suggestedInvoiceLetter(this.invoiceModalEditedCustomer);
        }
    }

    setInvoiceModalTaxId(taxId: string): void {
        this.invoiceModalTaxId = taxId;
        this.invoiceModalError = null;
    }

    /** El cliente con los datos fiscales tal como estan en el popup (editados o no). */
    get invoiceModalEditedCustomer(): CustomerResponse | null {
        const customer = this.invoiceModalCustomer;
        return customer
            ? { ...customer, ivaCondition: this.invoiceModalIvaCondition, taxId: this.invoiceModalTaxId.trim() || null }
            : null;
    }

    get invoiceModalCustomerChanged(): boolean {
        const customer = this.invoiceModalCustomer;
        if (!customer) {
            return false;
        }
        return (customer.ivaCondition ?? null) !== this.invoiceModalIvaCondition
            || (customer.taxId ?? '').trim() !== this.invoiceModalTaxId.trim();
    }

    /** Lo que falta para emitir la letra elegida (mismas reglas que el alta y que el back). */
    get invoiceModalIssue(): string | null {
        return invoicingCustomerIssue(this.invoiceModalEditedCustomer, this.invoiceModalLetter);
    }

    confirmInvoiceModal(): void {
        const sale = this.invoiceModalSale;
        const customer = this.invoiceModalCustomer;
        if (!sale || this.invoiceModalLoading || this.invoiceModalIssue || this.invoicingSaleId || this.invoiceModalSavingCustomer) {
            return;
        }
        if (!customer || !this.invoiceModalCustomerChanged) {
            this.submitInvoice(sale, this.invoiceModalLetter);
            return;
        }

        // Se guarda el cliente con TODOS sus datos actuales y solo cambian condicion y CUIT: el PUT
        // reemplaza el cliente completo. El domicilio va null y el back conserva el que tenia.
        this.invoiceModalSavingCustomer = true;
        this.customerService.updateCustomer({
            id: customer.id,
            name: customer.fullName || customer.name,
            firstName: customer.firstName,
            lastName: customer.lastName,
            email: customer.email || null,
            phone: customer.phone || null,
            documentType: customer.documentType ?? null,
            documentNumber: customer.documentNumber ?? null,
            taxId: this.invoiceModalTaxId.trim() || null,
            ivaCondition: this.invoiceModalIvaCondition,
            address: null
        }).subscribe({
            next: updated => {
                this.invoiceModalSavingCustomer = false;
                this.invoiceModalCustomer = updated;
                sale.customerTaxId = updated.taxId ?? null;
                this.submitInvoice(sale, this.invoiceModalLetter);
            },
            error: error => {
                this.invoiceModalSavingCustomer = false;
                this.invoiceModalError = error?.error?.detail ?? 'No se pudieron guardar los datos del cliente.';
            }
        });
    }

    private submitInvoice(sale: SaleResponse, letter?: InvoiceLetter): void {
        const wasInProgress = (sale.invoicingStatus ?? 1) === 2;

        this.invoicingSaleId = sale.id;
        this.saleService.invoiceSale(sale.id, letter).subscribe({
            next: response => {
                this.invoicingSaleId = null;
                this.invoiceModalSale = null;
                this.invoiceModalCustomer = null;
                sale.invoicingStatus = response.invoicingStatus;
                sale.fiscalNumber = response.number ?? null;
                sale.fiscalPointOfSale = response.pointOfSale ?? null;
                sale.fiscalDocumentType = response.fiscalDocumentType ?? sale.fiscalDocumentType;

                if (response.invoicingStatus === 3) {
                    const number = fiscalNumberLabel(response.pointOfSale, response.number);
                    this.toast.success(number ? `Comprobante ${number} autorizado.` : 'Comprobante autorizado.');
                } else if (wasInProgress) {
                    this.toast.success('El comprobante sigue en tramite en el servicio de facturacion.');
                } else {
                    this.toast.success('El comprobante quedo en tramite. Te avisamos cuando se autorice.');
                }
            },
            error: error => {
                this.invoicingSaleId = null;
                // La letra no le corresponde al cliente: no se pidio nada al servicio, la venta queda
                // como estaba y el motivo se muestra en el popup para corregirlo ahi.
                if (error?.error?.errorCode === 'Sales.Invoice.ReceiverInvalid' && this.invoiceModalSale) {
                    this.invoiceModalError = error.error.detail;
                    return;
                }
                this.invoiceModalSale = null;
                // El motivo real del rechazo viene del fisco y es lo unico accionable para el usuario
                // (ej. "falta el CUIT del receptor"): se muestra tal cual en vez de un generico.
                this.toast.error(error?.error?.detail ?? 'No se pudo emitir el comprobante.');
                // Solo se degrada el chip si la venta no venia ya con un tramite abierto: un fallo
                // al consultar no significa que el comprobante se haya rechazado.
                if (!wasInProgress) {
                    sale.invoicingStatus = 4;
                }
            }
        });
    }

    // ---------------- Receptores, reintento y regularizacion de la NC ----------------

    /** Solo ventas que tuvieron factura: lo demas no tiene receptor fiscal que mostrar. */
    private loadFiscalReceivers(saleId: string): void {
        const sale = this.sales.find(item => item.id === saleId);
        const status = sale?.invoicingStatus ?? 1;
        if (!this.canInvoice || (status !== 3 && status !== 5)) {
            return;
        }

        this.saleService.getFiscalReceivers(saleId).subscribe({
            next: receivers => this.fiscalReceiversBySaleId.set(saleId, receivers),
            // No bloquea nada: la barra sigue funcionando sin la linea del receptor.
            error: () => this.fiscalReceiversBySaleId.delete(saleId)
        });
    }

    fiscalReceivers(sale: SaleResponse): SaleFiscalReceiversResponse | null {
        const receivers = this.fiscalReceiversBySaleId.get(sale.id);
        return receivers?.available ? receivers : null;
    }

    /** Venta anulada con la factura todavia vigente: su NC quedo rechazada, en tramite o no salio. */
    canRetryCreditNote(sale: SaleResponse): boolean {
        return sale.idSaleStatus === 3 && (sale.invoicingStatus ?? 1) === 3;
    }

    canRegularizeCreditNote(sale: SaleResponse): boolean {
        return this.auth.hasPermission(PermissionCodes.salesInvoiceRegularize)
            && (this.fiscalReceivers(sale)?.regularizationStep ?? 'none') !== 'none';
    }

    retryCreditNote(sale: SaleResponse, confirmInvoiceReceiver = false): void {
        this.creditNoteBusySaleId = sale.id;
        this.saleService.retryCreditNote(sale.id, confirmInvoiceReceiver).subscribe({
            next: result => {
                this.creditNoteBusySaleId = null;
                this.toast.success(result.creditNoteStatus === 3
                    ? 'Nota de crédito emitida'
                    : 'La nota de crédito quedó en trámite');
                this.refreshFiscalDocuments(sale);
            },
            error: err => {
                this.creditNoteBusySaleId = null;
                if (!confirmInvoiceReceiver && isInvoiceReceiverChanged(err)) {
                    this.askInvoiceReceiver(sale, 'retry', () => this.retryCreditNote(sale, true));
                    return;
                }
                this.toast.error(err?.error?.detail ?? 'No se pudo emitir la nota de crédito.');
                this.refreshFiscalDocuments(sale);
            }
        });
    }

    async regularizeCreditNote(sale: SaleResponse): Promise<void> {
        const receivers = this.fiscalReceivers(sale);
        if (!receivers?.invoice || !(await this.confirmation.confirm(regularizationConfirmation(receivers)))) {
            return;
        }

        this.creditNoteBusySaleId = sale.id;
        this.saleService.regularizeCreditNote(sale.id).subscribe({
            next: result => {
                this.creditNoteBusySaleId = null;
                this.toast.success(result.completed
                    ? 'Nota de crédito regularizada'
                    : 'La regularización quedó en trámite: cuando se autorice, regularizá de nuevo para terminar.');
                this.refreshFiscalDocuments(sale);
            },
            error: err => {
                this.creditNoteBusySaleId = null;
                this.toast.error(err?.error?.detail ?? 'No se pudo regularizar la nota de crédito.');
                this.refreshFiscalDocuments(sale);
            }
        });
    }

    downloadDebitNotePdf(sale: SaleResponse): void {
        this.saleFiscalPdf.download(sale.id, 'debitNote');
    }

    private refreshFiscalDocuments(sale: SaleResponse): void {
        this.fiscalReceiversBySaleId.delete(sale.id);
        this.loadSales();
        this.loadFiscalReceivers(sale.id);
    }

    canDownloadCreditNote(sale: SaleResponse): boolean {
        return canDownloadSaleCreditNote(sale.invoicingStatus);
    }

    downloadInvoicePdf(sale: SaleResponse): void {
        this.saleFiscalPdf.download(sale.id, 'invoice');
    }

    downloadCreditNotePdf(sale: SaleResponse): void {
        this.saleFiscalPdf.download(sale.id, 'creditNote');
    }

    setDraftItemPrice(item: DraftItem, price: number): void {
        const numeric = parseFloat(price as any);
        item.unitPriceOverride = isNaN(numeric) ? 0 : numeric;
        item.total = item.unitPriceOverride * item.quantity;
    }

    setEditItemPrice(item: DraftItem, price: number): void {
        const numeric = parseFloat(price as any);
        item.unitPriceOverride = isNaN(numeric) ? 0 : numeric;
        item.total = item.unitPriceOverride * item.quantity;
    }

    private buildRequest(form: FormGroup, items: DraftItem[], paymentState: SalePaymentDraftState, customerId: string | null = null, surcharge = 0) {
    const raw = form.getRawValue();
    const canOverride = this.canOverridePrice;
    const rawChannel = raw.sourceChannel;
    const discount = form === this.lineForm ? this.createDiscount : this.editDiscount;
    const discountPercent = discount.percent > 0 ? discount.percent : 0;
    return {
        branchId: raw.branchId,
        customerId,
        idSaleStatus: Number(raw.idSaleStatus ?? 1),
        hasDelivery: Boolean(raw.hasDelivery),
        cashDrawerId: raw.cashDrawerId || null,
        payments: normalizeSalePayments(paymentState),
        tradeIns: normalizeSaleTradeIns(paymentState),
        noDeliverySurchargeTotal: surcharge > 0 ? surcharge : null,
        sourceChannel: (rawChannel !== null && rawChannel !== '' && rawChannel !== undefined) ? Number(rawChannel) as SaleSourceChannel : null,
        deliveryAddress: raw.deliveryAddress || null,
        contactPhone: (raw.contactPhone || '').trim() || null,
        notes: (raw.notes || '').trim() || null,
        generalDiscountPercent: discountPercent,
        generalDiscountReason: discountPercent > 0 ? (discount.reason.trim() || null) : null,
        // Con la sucursal en automatico el check no se ve: un valor que quedo tildado de otra
        // sucursal no tiene que viajar (el back lo tomaria como pedido explicito y bloquearia).
        requestInvoicing: this.showInvoicingCheck && Boolean(raw.requestInvoicing),
        // Solo el alta la usa, y solo cuando se pidio factura: es lo que el back valida.
        invoiceLetter: form === this.lineForm && this.createInvoicingRequested ? this.createInvoiceLetter : null,
        details: items.map(item => ({
            productId: item.product.id,
            quantity: item.quantity,
            ...(canOverride && item.unitPriceOverride !== undefined ? { unitPrice: item.unitPriceOverride } : {})
        }))
    };
}

saleChannelLabel(sale: SaleResponse): string {
    return this.saleSourceChannels.find(item => item.value === sale.sourceChannel)?.label ?? '';
}

saleChannelAsset(sale: SaleResponse): string | null {
    return this.saleSourceChannels.find(item => item.value === sale.sourceChannel)?.assetPath ?? null;
}

openChannelPopup(sale: SaleResponse): void {
    this.channelPopupSale = sale;
    this.channelPopupValue = sale.sourceChannel ?? null;
}

closeChannelPopup(): void {
    if (this.savingChannel) return;
    this.channelPopupSale = null;
    this.channelPopupValue = null;
}

selectChannelInPopup(value: SaleSourceChannel | null): void {
    this.channelPopupValue = value;
}

saveChannelPopup(): void {
    const sale = this.channelPopupSale;
    if (!sale || this.savingChannel) return;
    const newChannel = this.channelPopupValue;
    this.savingChannel = true;
    const request: CreateSaleRequest = {
        branchId: sale.branchId,
        customerId: sale.customerId ?? null,
        idSaleStatus: sale.idSaleStatus,
        hasDelivery: sale.hasDelivery,
        cashDrawerId: sale.cashDrawerId ?? null,
        payments: (sale.payments ?? []).map(salePaymentRequestFrom),
        tradeIns: (sale.tradeIns ?? []).map(t => ({ productId: t.productId, quantity: t.quantity, amount: t.amount })),
        details: sale.details.map(d => ({ productId: d.productId, quantity: d.quantity, unitPrice: d.unitPrice })),
        noDeliverySurchargeTotal: sale.noDeliverySurchargeTotal ?? null,
        deliveryAddress: sale.deliveryAddress ?? null,
        generalDiscountPercent: sale.generalDiscountPercent ?? 0,
        generalDiscountReason: sale.generalDiscountReason ?? null,
        sourceChannel: newChannel
    };
    this.saleService.updateSale(sale.id, request).subscribe({
        next: () => {
            this.sales = this.sales.map(s => s.id === sale.id ? { ...s, sourceChannel: newChannel } : s);
            this.toast.success('Canal de origen actualizado.');
            this.savingChannel = false;
            this.channelPopupSale = null;
            this.channelPopupValue = null;
        },
        error: () => {
            this.toast.error('No se pudo actualizar el canal.');
            this.savingChannel = false;
        }
    });
}

    canSendSaleWhatsApp(sale: SaleResponse): boolean {
    return this.whatsAppEnabled
        && Boolean(this.whatsAppPhoneNumber)
        && sale.idSaleStatus === 2
        && Boolean(sale.customerId);
}

    private async validatePaymentState(form: FormGroup, total: number, paymentState: SalePaymentDraftState, mode: 'crear' | 'editar'): Promise<boolean> {
    const payments = normalizeSalePayments(paymentState);
    const tradeIns = normalizeSaleTradeIns(paymentState);
    const coverage = roundMoney(
        payments.reduce((sum, item) => sum + item.amount, 0)
        + tradeIns.reduce((sum, item) => sum + item.amount, 0)
    );
    // La tarjeta viaja con su base: lo cobrado se compara con el total de la venta y el recargo va aparte.
    const isPaid = Number(form.get('idSaleStatus')?.value ?? 1) === 2;

    // Un canje a medio cargar no viaja con la venta: se avisa antes de guardar.
    const pendingTradeIns = pendingTradeInLines(paymentState)
        .map(line => describeTradeInLine(line, this.products));
    if (!await this.pendingTradeIn.confirmDiscard(pendingTradeIns)) {
        return false;
    }
    dropPendingTradeInLines(paymentState);

    const missingTransferBank = paymentState.payments.some(
        p => p.idPaymentMethod === 2 && p.amount > 0 && !p.transferBankId
    );
    if (missingTransferBank) {
        this.toast.error('Seleccioná el banco para el pago por transferencia.');
        return false;
    }

    const missingCardBank = paymentState.payments.some(
        p => p.idPaymentMethod === 3 && p.amount > 0 && (!p.cardBankId || !p.cardCuotas)
    );
    if (missingCardBank) {
        this.toast.error('Seleccioná el banco y las cuotas para el pago con tarjeta.');
        return false;
    }

    if (isPaid && coverage < total) {
        this.toast.error('El cobro no cubre el total de la venta.');
        return false;
    }

    if (!isPaid && coverage > total) {
        this.toast.error('Una venta en espera puede ser parcial, pero no superar el total.');
        return false;
    }

    const drawers = form === this.lineForm ? this.createDrawers : this.editDrawers;
    if (hasCashPayment(paymentState) && drawers.length > 0 && !form.get('cashDrawerId')?.value) {
        this.toast.error('Selecciona una caja para registrar el cobro en efectivo.');
        return false;
    }

    return true;
}

    private requiresCashDrawerFor(form: FormGroup, paymentState: SalePaymentDraftState): boolean {
    const drawers = form === this.lineForm ? this.createDrawers : this.editDrawers;
    return drawers.length > 0;
}

    private optionalNumber(value: unknown): number | null {
    if (value === '' || value === null || value === undefined) {
        return null;
    }

    return Number(value);
}

    private ensureSalesPageInRange(): void {
    this.currentSalesPage = Math.min(this.currentSalesPage, this.totalSalesPages);
}

    private sum(items: DraftItem[]): number {
    return items.reduce((total, item) => total + item.total, 0);
}

    private findProduct(productId: unknown): ProductResponse | null {
    const id = typeof productId === 'string' ? productId : '';
    return this.products.find(product => product.id === id) ?? null;
}

    private filterProducts(query: string): ProductResponse[] {
    const normalized = query.trim().toLowerCase();

    return this.products
        .filter(product => {
            if (!normalized) {
                return true;
            }

            const haystack = `${product.code} ${product.sku} ${product.brand} ${product.name} ${product.description || ''} ${product.id}`.toLowerCase();
            return haystack.includes(normalized);
        })
        .slice(0, 20);
}

    private productLabel(product: ProductResponse): string {
    return `${product.code} Â· ${product.brand} / ${product.name}`;
}
}

interface DraftItem {
    product: ProductResponse;
    quantity: number;
    total: number;
    unitPriceOverride?: number;
}

