<?php

declare(strict_types=1);

namespace Shopsys\AdministrationBundle\Component\Security\Role;

use Override;
use Shopsys\FrameworkBundle\Component\Context\AdminContext;
use Shopsys\FrameworkBundle\Component\Security\Role\CoreRoleProviderInterface;
use Shopsys\FrameworkBundle\Component\Security\Role\Permission;
use Shopsys\FrameworkBundle\Component\Security\Role\Role;
use Shopsys\FrameworkBundle\Component\Security\Role\RoleCollection;
use Shopsys\FrameworkBundle\Component\Security\Role\SystemRole;

/**
 * Provides default platform roles for admin controllers
 */
class CoreAdminRoleProvider implements CoreRoleProviderInterface
{
    public const string ROLE_ORDER = 'ROLE_ORDER';
    public const string ROLE_CUSTOMER = 'ROLE_CUSTOMER';
    public const string ROLE_SALES_REPRESENTATIVE = 'ROLE_SALES_REPRESENTATIVE';
    public const string ROLE_ORDER_STATUS = 'ROLE_ORDER_STATUS';
    public const string ROLE_COMPLAINT = 'ROLE_COMPLAINT';
    public const string ROLE_COMPLAINT_STATUS = 'ROLE_COMPLAINT_STATUS';
    public const string ROLE_INQUIRY = 'ROLE_INQUIRY';
    public const string ROLE_PRODUCT = 'ROLE_PRODUCT';
    public const string ROLE_TOP_PRODUCT = 'ROLE_TOP_PRODUCT';
    public const string ROLE_BESTSELLING_PRODUCT = 'ROLE_BESTSELLING_PRODUCT';
    public const string ROLE_FLAG = 'ROLE_FLAG';
    public const string ROLE_PARAMETER = 'ROLE_PARAMETER';
    public const string ROLE_PARAMETER_GROUP = 'ROLE_PARAMETER_GROUP';
    public const string ROLE_PARAMETER_VALUE = 'ROLE_PARAMETER_VALUE';
    public const string ROLE_UNIT = 'ROLE_UNIT';
    public const string ROLE_CATEGORY = 'ROLE_CATEGORY';
    public const string ROLE_TOP_CATEGORY = 'ROLE_TOP_CATEGORY';
    public const string ROLE_BRAND = 'ROLE_BRAND';
    public const string ROLE_STOCK = 'ROLE_STOCK';
    public const string ROLE_PRICE_LIST = 'ROLE_PRICE_LIST';
    public const string ROLE_NEWSLETTER = 'ROLE_NEWSLETTER';
    public const string ROLE_PROMO_CODE = 'ROLE_PROMO_CODE';
    public const string ROLE_ADVERT = 'ROLE_ADVERT';
    public const string ROLE_SLIDER_ITEM = 'ROLE_SLIDER_ITEM';
    public const string ROLE_ARTICLE = 'ROLE_ARTICLE';
    public const string ROLE_BLOG_CATEGORY = 'ROLE_BLOG_CATEGORY';
    public const string ROLE_BLOG_ARTICLE = 'ROLE_BLOG_ARTICLE';
    public const string ROLE_NAVIGATION = 'ROLE_NAVIGATION';
    public const string ROLE_NOTIFICATION_BAR = 'ROLE_NOTIFICATION_BAR';
    public const string ROLE_PRICING_GROUP = 'ROLE_PRICING_GROUP';
    public const string ROLE_VAT = 'ROLE_VAT';
    public const string ROLE_DOMAIN = 'ROLE_DOMAIN';
    public const string ROLE_SHOP_INFO = 'ROLE_SHOP_INFO';
    public const string ROLE_MAIL_SETTING = 'ROLE_MAIL_SETTING';
    public const string ROLE_MAIL_TEMPLATE = 'ROLE_MAIL_TEMPLATE';
    public const string ROLE_FREE_TRANSPORT_AND_PAYMENT = 'ROLE_FREE_TRANSPORT_AND_PAYMENT';
    public const string ROLE_TRANSPORT_AND_PAYMENT = 'ROLE_TRANSPORT_AND_PAYMENT';
    public const string ROLE_COUNTRY = 'ROLE_COUNTRY';
    public const string ROLE_STORE = 'ROLE_STORE';
    public const string ROLE_CONTACT_FORM = 'ROLE_CONTACT_FORM';
    public const string ROLE_LANGUAGE_CONSTANTS = 'ROLE_LANGUAGE_CONSTANTS';
    public const string ROLE_CLOSED_DAYS = 'ROLE_CLOSED_DAYS';
    public const string ROLE_ORDER_SUBMITTED = 'ROLE_ORDER_SUBMITTED';
    public const string ROLE_LEGAL_CONDITIONS = 'ROLE_LEGAL_CONDITIONS';
    public const string ROLE_PRIVACY_POLICY = 'ROLE_PRIVACY_POLICY';
    public const string ROLE_PERSONAL_DATA = 'ROLE_PERSONAL_DATA';
    public const string ROLE_USER_CONSENT_POLICY = 'ROLE_USER_CONSENT_POLICY';
    public const string ROLE_SEO = 'ROLE_SEO';
    public const string ROLE_CATEGORY_SEO = 'ROLE_CATEGORY_SEO';
    public const string ROLE_FRIENDLY_URL = 'ROLE_FRIENDLY_URL';
    public const string ROLE_HEUREKA = 'ROLE_HEUREKA';
    public const string ROLE_FEED = 'ROLE_FEED';
    public const string ROLE_TRANSFER = 'ROLE_TRANSFER';
    public const string ROLE_FILES = 'ROLE_FILES';
    public const string ROLE_WATCHDOG = 'ROLE_WATCHDOG';
    public const string ROLE_ADMINISTRATOR = 'ROLE_ADMINISTRATOR';

    /**
     * @return int
     */
    #[Override]
    public function getPriority(): int
    {
        return -1;
    }

    /**
     * @return class-string<\Shopsys\FrameworkBundle\Component\Context\AbstractContext>
     */
    #[Override]
    public function getTargetContext(): string
    {
        return AdminContext::class;
    }

    /**
     * @param \Shopsys\FrameworkBundle\Component\Security\Role\RoleCollection $roleCollection
     */
    #[Override]
    public function configureRoles(RoleCollection $roleCollection): void
    {
        // Those are special roles that are always present in the system.
        $roleCollection->add(new Role(SystemRole::ADMIN, t('Administrator'), allowOverwrite: false));
        $roleCollection->add(new Role(SystemRole::SUPER_ADMIN, t('Super Administrator'), allowOverwrite: false));
        $roleCollection->add(new Role(SystemRole::ALL, t('All permissions'), allowOverwrite: false));
        $roleCollection->add(new Role(SystemRole::ALL_VIEW, t('All view permissions'), allowOverwrite: false));
        $roleCollection->add(new Role(SystemRole::PUBLIC_ACCESS, t('Public access'), allowOverwrite: false));

        $coreRoles = [
            AdminRoleSectionsProvider::ORDERS_CUSTOMERS => $this->getOrdersAndCustomersRoles(),
            AdminRoleSectionsProvider::PRODUCTS_CATALOG => $this->getProductsAndCatalogRoles(),
            AdminRoleSectionsProvider::MARKETING_PROMOTIONS => $this->getMarketingAndPromotionsRoles(),
            AdminRoleSectionsProvider::CONTENT_MANAGEMENT => $this->getContentManagementRoles(),
            AdminRoleSectionsProvider::SETTINGS_CONFIGURATION => $this->getSettingsAndConfigurationRoles(),
            AdminRoleSectionsProvider::LEGAL_COMPLIANCE => $this->getLegalAndComplianceRoles(),
            AdminRoleSectionsProvider::SEO_MARKETING_TOOLS => $this->getSeoAndMarketingToolsRoles(),
            AdminRoleSectionsProvider::SYSTEM_TOOLS => $this->getSystemToolsRoles(),
        ];

        foreach ($coreRoles as $section => $roles) {
            foreach ($roles as $role) {
                $role->setRoleSection($section);
                $roleCollection->add($role);
            }
        }
    }

    /**
     * @return \Shopsys\FrameworkBundle\Component\Security\Role\Role[]
     */
    protected function getOrdersAndCustomersRoles(): array
    {
        return [
            new Role(self::ROLE_ORDER, t('Orders'), [Permission::FULL]),
            new Role(self::ROLE_CUSTOMER, t('Customers'), [Permission::FULL]),
            new Role(self::ROLE_SALES_REPRESENTATIVE, t('Sales representatives'), [Permission::FULL]),
            new Role(self::ROLE_ORDER_STATUS, t('Order statuses'), [Permission::FULL]),
            new Role(self::ROLE_COMPLAINT, t('Complaints'), [Permission::FULL]),
            new Role(self::ROLE_COMPLAINT_STATUS, t('Complaint statuses'), [Permission::FULL]),
            new Role(self::ROLE_INQUIRY, t('Inquiries'), [Permission::VIEW]),
        ];
    }

    /**
     * @return \Shopsys\FrameworkBundle\Component\Security\Role\Role[]
     */
    protected function getProductsAndCatalogRoles(): array
    {
        return [
            new Role(self::ROLE_PRODUCT, t('Products'), [Permission::FULL]),
            new Role(self::ROLE_TOP_PRODUCT, t('Top products'), [Permission::VIEW, Permission::EDIT]),
            new Role(self::ROLE_BESTSELLING_PRODUCT, t('Bestselling products'), [Permission::VIEW, Permission::EDIT]),
            new Role(self::ROLE_FLAG, t('Flags'), [Permission::FULL]),
            new Role(self::ROLE_PARAMETER, t('Parameters'), [Permission::FULL]),
            new Role(self::ROLE_PARAMETER_GROUP, t('Parameter groups'), [Permission::FULL]),
            new Role(self::ROLE_PARAMETER_VALUE, t('Color parameter values'), [Permission::FULL]),
            new Role(self::ROLE_UNIT, t('Units'), [Permission::FULL]),
            new Role(self::ROLE_CATEGORY, t('Categories'), [Permission::FULL]),
            new Role(self::ROLE_TOP_CATEGORY, t('Top categories'), [Permission::VIEW, Permission::EDIT]),
            new Role(self::ROLE_BRAND, t('Brands'), [Permission::FULL]),
            new Role(self::ROLE_STOCK, t('Warehouses'), [Permission::FULL]),
            new Role(self::ROLE_PRICE_LIST, t('Price lists'), [Permission::FULL]),
        ];
    }

    /**
     * @return \Shopsys\FrameworkBundle\Component\Security\Role\Role[]
     */
    protected function getMarketingAndPromotionsRoles(): array
    {
        return [
            new Role(self::ROLE_NEWSLETTER, t('Newsletter'), [Permission::FULL]),
            new Role(self::ROLE_PROMO_CODE, t('Promo codes'), [Permission::FULL]),
            new Role(self::ROLE_ADVERT, t('Adverts'), [Permission::FULL]),
            new Role(self::ROLE_SLIDER_ITEM, t('Slider items'), [Permission::FULL]),
        ];
    }

    /**
     * @return \Shopsys\FrameworkBundle\Component\Security\Role\Role[]
     */
    protected function getContentManagementRoles(): array
    {
        return [
            new Role(self::ROLE_ARTICLE, t('Articles'), [Permission::FULL]),
            new Role(self::ROLE_BLOG_CATEGORY, t('Blog category'), [Permission::FULL]),
            new Role(self::ROLE_BLOG_ARTICLE, t('Blog article'), [Permission::FULL]),
            new Role(self::ROLE_NAVIGATION, t('Navigation'), [Permission::FULL]),
            new Role(self::ROLE_NOTIFICATION_BAR, t('Notification bar'), [Permission::FULL]),
        ];
    }

    /**
     * @return \Shopsys\FrameworkBundle\Component\Security\Role\Role[]
     */
    protected function getSettingsAndConfigurationRoles(): array
    {
        return [
            new Role(self::ROLE_PRICING_GROUP, t('Pricing groups'), [Permission::FULL]),
            new Role(self::ROLE_VAT, t('Vats'), [Permission::FULL]),
            new Role(self::ROLE_DOMAIN, t('E-shop identification'), [Permission::FULL]),
            new Role(self::ROLE_SHOP_INFO, t('Operator information'), [Permission::FULL]),
            new Role(self::ROLE_MAIL_SETTING, t('Mail setting'), [Permission::FULL]),
            new Role(self::ROLE_MAIL_TEMPLATE, t('Mail templates'), [Permission::FULL]),
            new Role(self::ROLE_FREE_TRANSPORT_AND_PAYMENT, t('Free transport and payment'), [Permission::FULL]),
            new Role(self::ROLE_TRANSPORT_AND_PAYMENT, t('Transports and payments'), [Permission::FULL]),
            new Role(self::ROLE_COUNTRY, t('Countries'), [Permission::FULL]),
            new Role(self::ROLE_STORE, t('Stores'), [Permission::FULL]),
            new Role(self::ROLE_CONTACT_FORM, t('Contact form'), [Permission::VIEW, Permission::EDIT]),
            new Role(self::ROLE_LANGUAGE_CONSTANTS, t('Language constants'), [Permission::FULL]),
            new Role(self::ROLE_CLOSED_DAYS, t('Closed days'), [Permission::FULL]),
        ];
    }

    /**
     * @return \Shopsys\FrameworkBundle\Component\Security\Role\Role[]
     */
    protected function getLegalAndComplianceRoles(): array
    {
        return [
            new Role(self::ROLE_ORDER_SUBMITTED, t('Order submitted page setting'), [Permission::FULL]),
            new Role(self::ROLE_LEGAL_CONDITIONS, t('Legal conditions article setting'), [Permission::FULL]),
            new Role(self::ROLE_PRIVACY_POLICY, t('Privacy policy article setting'), [Permission::FULL]),
            new Role(self::ROLE_PERSONAL_DATA, t('Personal data access pages setting'), [Permission::FULL]),
            new Role(self::ROLE_USER_CONSENT_POLICY, t('User consent policy article setting'), [Permission::FULL]),
        ];
    }

    /**
     * @return \Shopsys\FrameworkBundle\Component\Security\Role\Role[]
     */
    protected function getSeoAndMarketingToolsRoles(): array
    {
        return [
            new Role(self::ROLE_SEO, t('SEO'), [Permission::FULL]),
            new Role(self::ROLE_CATEGORY_SEO, t('Categories extended SEO'), [Permission::FULL]),
            new Role(self::ROLE_FRIENDLY_URL, t('Unused friendly URLs'), [Permission::VIEW, Permission::DELETE]),
            new Role(self::ROLE_HEUREKA, t('Heureka setting'), [Permission::VIEW, Permission::EDIT]),
            new Role(self::ROLE_FEED, t('Feeds'), [Permission::VIEW, Permission::EDIT]),
        ];
    }

    /**
     * @return \Shopsys\FrameworkBundle\Component\Security\Role\Role[]
     */
    protected function getSystemToolsRoles(): array
    {
        return [
            new Role(self::ROLE_TRANSFER, t('Transfers'), [Permission::VIEW, Permission::DELETE]),
            new Role(self::ROLE_FILES, t('Files'), [Permission::FULL]),
            new Role(self::ROLE_WATCHDOG, t('Watchdogs'), [Permission::VIEW, Permission::EDIT, Permission::DELETE]),
            new Role(self::ROLE_ADMINISTRATOR, t('Administrators'), [Permission::FULL]),
        ];
    }
}
