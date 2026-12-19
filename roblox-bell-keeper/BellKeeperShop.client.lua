--[[
	Bell Keeper - shop buttons.
	Put this in a LocalScript inside StarterPlayer > StarterPlayerScripts.
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local MarketplaceService = game:GetService("MarketplaceService")

local player = Players.LocalPlayer
local shopFolder = ReplicatedStorage:WaitForChild("BellKeeperShop")

local gui = Instance.new("ScreenGui")
gui.Name = "BellKeeperShopUI"
gui.ResetOnSpawn = false
gui.Parent = player:WaitForChild("PlayerGui")

local holder = Instance.new("Frame")
holder.BackgroundTransparency = 1
holder.Size = UDim2.new(0, 190, 0, 200)
holder.Position = UDim2.new(1, -200, 0.5, -100)
holder.Parent = gui
local layout = Instance.new("UIListLayout")
layout.Padding = UDim.new(0, 8)
layout.SortOrder = Enum.SortOrder.LayoutOrder
layout.Parent = holder

local items = shopFolder:GetChildren()
table.sort(items, function(a, b)
	return (a:GetAttribute("Order") or 0) < (b:GetAttribute("Order") or 0)
end)

for _, item in items do
	local button = Instance.new("TextButton")
	button.Size = UDim2.new(1, 0, 0, 52)
	button.LayoutOrder = item:GetAttribute("Order") or 0
	button.BackgroundColor3 = item.Value == 0 and Color3.fromRGB(90, 90, 100) or Color3.fromRGB(235, 175, 40)
	button.Font = Enum.Font.GothamBold
	button.TextScaled = true
	button.TextColor3 = Color3.new(1, 1, 1)
	button.TextStrokeTransparency = 0.4
	button.Text = item:GetAttribute("Title") .. (item.Value == 0 and "  (soon)" or "")
	button.Parent = holder
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 10)
	corner.Parent = button

	if item.Value ~= 0 then
		task.spawn(function()
			local ok, info = pcall(MarketplaceService.GetProductInfo, MarketplaceService, item.Value, Enum.InfoType.Product)
			if ok and info and info.PriceInRobux then
				button.Text = item:GetAttribute("Title") .. "  R$" .. info.PriceInRobux
			end
		end)
	end

	button.Activated:Connect(function()
		if item.Value ~= 0 then
			MarketplaceService:PromptProductPurchase(player, item.Value)
		end
	end)
end
